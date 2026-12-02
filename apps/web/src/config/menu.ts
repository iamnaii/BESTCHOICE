import { NAV_LABELS } from './work-navigation';
import { groupShopMenu } from './shop-menu';
import { getMenuIcon, MENU_GROUP_ICONS } from './navigation-icons';
import { WORK_COMPANY } from '@/lib/company-scope';
import { resolveCompanyAccess } from '@installment/shared';
import type { NavigationIcon } from '@/config/navigation-icons';
import { settingsNavEntries } from './settings-access';
import type { SettingsRole } from './settings-registry';
import {
  PackageMinus,
  ShoppingCart,
  Users,
  Smartphone,
  FileCheck,
  FileSearch,
  HandCoins,
  Warehouse,
  Coins,
  Home,
  TrendingUp,
  ClipboardList,
  Building2,
  AlertTriangle,
  BarChart3,
  CircleDollarSign,
  Banknote,
  Wallet,
  FileText,
  Lock,
  CalendarClock,
  Receipt,
  PieChart,
  Calculator,
  Landmark,
  CalendarDays,
  Plug,
  BadgePercent,
  ScrollText,
  MessageSquareMore,
  MoreHorizontal,
  CheckSquare,
  Tag,
  TrendingDown,
  BookOpen,
  History,
  // SP5 — SHOP additions
  ShieldCheck,
  // P3-SP5 — SHOP-side accounting menu icon
  Store,
  // P2-SP2 / P4 — document config menu
  Mail,
  // Unified contact party-master — สมุดผู้ติดต่อ
  ArrowLeft,
  BookUser, Camera, Clock, Timer, Scale,
} from '@/lib/icons';

/* ── Types ─────────────────────────────────────────── */

export type MenuBadgeKey =
  | 'chat-unread'
  | 'asset-draft-count'
  | 'qc-pending-count'
  | 'stock-adjustment-pending';

/** Logical zone — sidebar splits navigation into these contexts */
export type Zone = 'shop' | 'fin' | 'settings';

/** Hint shown on placeholder pages so users see which SP will deliver it */
export interface PlaceholderInfo {
  trackingSP: 'SP2' | 'SP3' | 'SP4' | 'SP5' | 'SP6';
  trackingIssueUrl?: string;
  eta?: string;
}

export interface MenuItem {
  label: string;
  path: string;
  icon: NavigationIcon;
  children?: MenuItem[];   // when present, item renders as collapsible group (path is not navigable)
  badgeKey?: MenuBadgeKey; // optional dynamic count badge
  placeholder?: PlaceholderInfo; // marks the destination as a placeholder owned by a future SP
}

export interface MenuSection {
  key: string;
  label: string;
  icon: NavigationIcon;
  zone?: Zone; // optional during SP1 staged rollout; required at render once all configs are tagged (Task 6)
  items: MenuItem[];
}

export interface BottomNavItem {
  label: string;
  path: string;
  icon: NavigationIcon;
  badgeKey?: MenuBadgeKey;  // promoted from inline 'chat-unread' literal
  /** 'sidebar' = เปิดลิ้นชักเมนู, 'exit-settings' = ออกจากโหมดตั้งค่า (สลับโซน + navigate)
   *  ทั้งคู่ไม่ใช่ลิงก์ — `path` เป็นแค่ sentinel ที่ไม่มีใคร navigate ไป */
  action?: 'sidebar' | 'exit-settings';
}

export interface RoleMenuConfig {
  sidebar: MenuSection[];
  bottomNav: BottomNavItem[];
}

export interface RoleZoneConfig {
  /** Pills visible to this role (1 zone → no pill switcher) */
  zones: Zone[];
  /** Default zone if no URL/localStorage value */
  defaultZone: Zone;
  /** Show gear (Settings) icon? */
  showSettingsGear: boolean;
  /** All sections across all zones — filtered at render */
  sections: MenuSection[];
  /** BottomNav items per zone */
  bottomNav: Record<Zone, BottomNavItem[]>;
}

/* ── Shared menu items ─────────────────────────────── */

// Asset section — promoted to its own top-level section per owner directive
// ("เอาสินทรัพย์ แยกออกจากบัญชีเลยดีกว่า"). Previously nested as a
// collapsible item inside "บัญชี & รายงาน" via the now-removed assetMenuItem.
// Shared across OWNER / FINANCE_MANAGER / ACCOUNTANT — visible to roles that
// own asset workflows. The `asset-draft-count` badge moves from the parent
// to the "บันทึกซื้อ" item where drafts are actually listed.
// SP1 zone tag: 'fin' — assets are FINANCE-side per spec §3.2
// Collapsed to ONE entry (2026-08-10, owner mockup) — the 7 sub-views
// (เอกสาร / ทะเบียน+NBV / สมุดรายวัน / สรุปแยกหมวด / ค่าเสื่อม / ปิดงวด / Audit)
// now live as in-page tabs (AssetHubTabs) on top of every asset page.
const assetMenuSection: MenuSection = {
  key: 'asset',
  label: 'สินทรัพย์',
  icon: Landmark,
  zone: 'fin',
  items: [
    { label: 'สินทรัพย์ถาวร', path: '/assets', icon: Landmark, badgeKey: 'asset-draft-count' },
  ],
};

/* ── โซนไฟแนนซ์ — กลุ่มใช้ร่วม OWNER / FINANCE_MANAGER / ACCOUNTANT (PEAK 2026-11-17) ──
 * จัดตาม PEAK: กลุ่มหนึ่งมีงานชนิดเดียว · ลำดับกลุ่มทุกตำแหน่ง
 *   ภาพรวม → รายรับ → ติดตามหนี้ → รายจ่าย → สินทรัพย์ → การเงิน → ภาษี
 *   → บัญชี & งบการเงิน → ปิดงวด & ทุน → รายงาน
 * ใช้ร่วมแบบเดียวกับ assetMenuSection — ใส่ได้เฉพาะเมนูที่ ProtectedRoute อนุญาตครบทั้ง 3 ตำแหน่ง
 * (ไม่งั้น route-reachability ทิศ B แดง) · กลุ่มที่สิทธิ์ต่างกันเขียนต่อตำแหน่ง ใช้รายการย่อยด้านล่าง
 */
const finRevenueSection: MenuSection = {
  key: 'fin-revenue',
  label: 'รายรับ',
  icon: TrendingUp,
  zone: 'fin',
  items: [
    { label: NAV_LABELS.payments, path: '/payments', icon: HandCoins },
    { label: 'รายได้อื่น', path: '/other-income', icon: TrendingUp },
    { label: 'เอกสารยกเลิกสัญญา', path: '/finance/contract-cancellation', icon: FileText },
    // P4-SP2 — ตั้งค่าส่งใบเสร็จอัตโนมัติ · อยู่โซนนี้เพราะ FM/ACC เข้าได้ แต่หมวดตั้งค่าบางหมวดเห็นเฉพาะเจ้าของ
    { label: 'ใบเสร็จอิเล็กทรอนิกส์อัตโนมัติ', path: '/finance/e-receipt-auto', icon: Receipt },
  ],
};

const finExpenseSection: MenuSection = {
  key: 'fin-expense',
  label: 'รายจ่าย',
  icon: TrendingDown,
  zone: 'fin',
  items: [
    { label: 'จ่ายให้หน้าร้าน', path: '/accounting/intercompany', icon: Store },
    { label: NAV_LABELS.expenses, path: '/expenses', icon: Receipt },
    { label: 'บิลประจำ', path: '/expenses/recurring-bills', icon: CalendarClock },
  ],
};

const finCashSection: MenuSection = {
  key: 'fin-cash',
  label: 'การเงิน',
  icon: Landmark,
  zone: 'fin',
  items: [
    // SP6 — Bank/Cash account directory (mirrors CoA 11-1101..1203) · ผังบัญชีอยู่ settings › บัญชี & ภาษี
    { label: NAV_LABELS.cashBank, path: '/finance/bank-accounts', icon: Landmark },
  ],
};

const finTaxSection: MenuSection = {
  key: 'fin-tax',
  label: 'ภาษี',
  icon: Calculator,
  zone: 'fin',
  items: [
    { label: NAV_LABELS.vat, path: '/finance/vat', icon: Receipt },
    { label: NAV_LABELS.wht, path: '/finance/wht', icon: Receipt },
    { label: 'ภ.ง.ด.1 เงินเดือน (รายพนักงาน)', path: '/finance/wht-report', icon: Receipt },
    { label: 'ประกันสังคม (สปส.1-10)', path: '/finance/sso-report', icon: Receipt },
    { label: 'ภ.ง.ด.1ก / ใบ 50 ทวิ (รายปี)', path: '/finance/wht-annual', icon: Receipt },
    { label: 'e-Tax Invoice', path: '/finance/e-tax', icon: FileText },
    // รายงานรายการสมุดรายวันที่มีบัญชี VAT ของเดือน (VatAutoJournalPage) — อ่านอย่างเดียว
    { label: 'รายการบัญชี VAT อัตโนมัติ', path: '/finance/vat-auto-journal', icon: Calculator },
  ],
};

const finStatementsSection: MenuSection = {
  key: 'fin-statements',
  label: 'บัญชี & งบการเงิน',
  icon: PieChart,
  zone: 'fin',
  items: [
    { label: NAV_LABELS.generalJournal, path: '/finance/general-journal', icon: BookOpen },
    { label: NAV_LABELS.generalLedger, path: '/finance/general-ledger', icon: BookOpen },
    // งบทดลองแบบช่วงเวลา (ยอดยกมา / ระหว่างงวด / ยอดคงเหลือ) — กดบัญชีแล้วเปิดบัญชีแยกประเภท (2026-11-18)
    { label: NAV_LABELS.trialBalance, path: '/finance/trial-balance', icon: Scale },
    // CSV §5 — "งบ 4 ประเภท" (full 4-statement set per TFRS)
    { label: NAV_LABELS.balanceSheet, path: '/finance/balance-sheet', icon: Landmark },
    { label: NAV_LABELS.profitLoss, path: '/profit-loss', icon: PieChart },
    { label: NAV_LABELS.cashFlow, path: '/finance/cash-flow', icon: Banknote },
    { label: NAV_LABELS.equityStatement, path: '/finance/equity-statement', icon: BarChart3 },
  ],
};

/** ปิดงวด & ทุน — เจ้าของแทรก "งวดบัญชี" (/accounting/periods เป็น roles={['OWNER']}) ระหว่างสองชุดนี้ */
const FIN_CLOSE_HEAD_ITEMS: MenuItem[] = [
  { label: 'ปิดบัญชีรายเดือน', path: '/monthly-close', icon: CalendarDays },
  { label: 'ปิดบัญชีสิ้นปี', path: '/finance/year-end-closing', icon: CalendarDays },
];
const FIN_CLOSE_TAIL_ITEMS: MenuItem[] = [
  { label: 'ตรวจสอบบัญชี', path: '/financial-audit', icon: ClipboardList },
  // P3-SP3 — PEAK CSV export (mapping config lives in /settings#peak-mapping)
  { label: 'ส่งออก PEAK CSV', path: '/finance/peak-export', icon: Plug },
  { label: 'ส่วนของผู้ถือหุ้น', path: '/finance/equity', icon: Landmark },
  { label: 'ทะเบียนปันผล + ภ.ง.ด.2', path: '/finance/dividend-register', icon: Coins },
];

const IMPORTED_SALES_ITEM: MenuItem = { label: 'ยอดขายย้อนหลัง (Tooltify)', path: '/imported-sales', icon: History };
/** รายงาน — ค่าคอมมิชชันต่อท้ายเฉพาะตำแหน่งที่ route อนุญาต (OWNER / FINANCE_MANAGER) */
const FIN_REPORT_ITEMS: MenuItem[] = [
  { label: 'รายงานรวม', path: '/reports', icon: BarChart3 },
  { label: 'รายงานลูกหนี้และอายุหนี้', path: '/finance/aging-report', icon: AlertTriangle },
  { label: 'รายงานหนี้สูญ', path: '/finance/bad-debt-report', icon: TrendingDown },
  { label: 'รายงานลูกหนี้ระหว่างบริษัท', path: '/finance/intercompany-report', icon: Building2 },
];
const COMMISSIONS_REPORT_ITEM: MenuItem = { label: 'ค่าคอมมิชชัน', path: '/commissions', icon: Coins };

/* ── SALES — พนักงานขาย ────────────────────────────── */

const SALES_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'sales-work',
      label: 'ขาย',
      icon: ShoppingCart,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.sales, path: '/pos', icon: ShoppingCart },
        { label: 'การจอง / มัดจำ', path: '/bookings', icon: CalendarDays },
        { label: 'นัดเข้าร้าน', path: '/appointments', icon: CalendarDays },
        { label: 'ลูกค้า', path: '/customers', icon: Users },
        { label: 'ตรวจเครดิต', path: '/credit-checks', icon: ShieldCheck },
        { label: 'รับซื้อมือสอง', path: '/trade-in', icon: Smartphone },
        // route อนุญาต role นี้อยู่แล้ว แต่เดิมไม่มีในเมนู ⇒ MainLayout เด้งกลับ Dashboard
        // พร้อม toast "ไม่มีสิทธิ์" ทั้งที่มีสิทธิ์ (E2E role-access จับไว้ ปักที่ route-reachability.test.ts)
        { label: 'รายการขาย', path: '/sales', icon: TrendingUp },
        { label: 'สรุปเงินรายวัน', path: '/shop/daily-cash', icon: Banknote },
      ],
    },
    {
      key: 'sales-contracts',
      label: 'สัญญา & ชำระ',
      icon: FileCheck,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        { label: NAV_LABELS.payments, path: '/payments', icon: HandCoins },
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        { label: 'หลังการขาย', path: '/after-sales', icon: ShieldCheck },
      ],
    },
    {
      key: 'sales-tools',
      label: 'เครื่องมือ',
      icon: Warehouse,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: NAV_LABELS.prices, path: '/prices', icon: BadgePercent },
        { label: 'รายการสินค้า', path: '/stock/products', icon: ClipboardList },
        { label: 'ตัดสินค้า', path: '/stock/adjustments', icon: PackageMinus, badgeKey: 'stock-adjustment-pending' },
        { label: 'พิมพ์สติกเกอร์', path: '/stickers', icon: Tag },
        { label: 'ค่าคอมมิชชัน', path: '/commissions', icon: Coins },
        { label: 'งานของทีม', path: '/todos', icon: CheckSquare },
        { label: 'เวลาทำงานของฉัน', path: '/attendance/me', icon: Timer },
      ],
    },
  ],
  bottomNav: [
    { label: NAV_LABELS.sales, path: '/pos', icon: ShoppingCart },
    { label: 'ลูกค้า', path: '/customers', icon: Users },
    { label: 'สัญญา', path: '/contracts', icon: FileCheck },
    { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
    { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
  ],
};

/* ── BRANCH_MANAGER — ผจก.สาขา ────────────────────── */

const BRANCH_MANAGER_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'bm-overview',
      label: 'ภาพรวม',
      icon: Home,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.home, path: '/', icon: Home },
        { label: 'รายการขาย', path: '/sales', icon: TrendingUp },
        { label: 'สรุปเงินรายวัน', path: '/shop/daily-cash', icon: Banknote },
        { label: 'งานของทีม', path: '/todos', icon: CheckSquare },
        { label: 'เวลาทำงานของฉัน', path: '/attendance/me', icon: Timer },
        { label: 'ลงเวลา', path: '/attendance', icon: Clock },
        // route อนุญาต role นี้อยู่แล้ว แต่เมนูไม่มี ⇒ MainLayout เด้ง (route-reachability.test.ts)
        { label: NAV_LABELS.profitLoss, path: '/profit-loss', icon: PieChart },
      ],
    },
    {
      key: 'bm-sales',
      label: 'ขาย',
      icon: ShoppingCart,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.sales, path: '/pos', icon: ShoppingCart },
        { label: 'การจอง / มัดจำ', path: '/bookings', icon: CalendarDays },
        { label: 'นัดเข้าร้าน', path: '/appointments', icon: CalendarDays },
        { label: 'ลูกค้า', path: '/customers', icon: Users },
        { label: 'ตรวจเครดิต', path: '/credit-checks', icon: ShieldCheck },
        { label: 'รับซื้อมือสอง', path: '/trade-in', icon: Smartphone },
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        { label: NAV_LABELS.payments, path: '/payments', icon: HandCoins },
        { label: 'จัดการอุปกรณ์', path: '/mdm', icon: Smartphone },
        { label: 'หลังการขาย', path: '/after-sales', icon: ShieldCheck },
      ],
    },
    {
      key: 'bm-inventory',
      label: 'คลัง & จัดซื้อ',
      icon: Warehouse,
      zone: 'shop',
      // ลำดับเดียวกับ owner-inventory: 'ภาพรวมคลัง' บนสุด แล้วค่อยไล่ตาม flow
      // (เดิมเรียงกลับหัว คือเอาปลายทาง คลัง/สติกเกอร์ ขึ้นก่อนต้นทาง PO/ผู้จัดจำหน่าย)
      // ผจก.สาขาไม่มี 'รับซื้อมือสอง' ตรงนี้ — อยู่ในหมวด "ขาย" ของ role นี้
      items: [
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: NAV_LABELS.prices, path: '/prices', icon: BadgePercent },
        { label: 'ผู้จัดจำหน่าย', path: '/suppliers', icon: Building2 },
        { label: 'สั่งซื้อ (PO)', path: '/purchase-orders', icon: ClipboardList },
        { label: 'รอถ่ายรูป', path: '/purchase-orders/qc', icon: Camera, badgeKey: 'qc-pending-count' },
        { label: 'รายการสินค้า', path: '/stock/products', icon: ClipboardList },
        { label: 'ตัดสินค้า', path: '/stock/adjustments', icon: PackageMinus, badgeKey: 'stock-adjustment-pending' },
        { label: 'พิมพ์สติกเกอร์', path: '/stickers', icon: Tag },
        // route อนุญาต BRANCH_MANAGER อยู่แล้ว แต่เดิมไม่มีในเมนู ⇒ MainLayout เด้งกลับ
        // Dashboard พร้อม toast "ไม่มีสิทธิ์" ทั้งที่มีสิทธิ์ (ปักที่ route-reachability.test.ts)
        { label: NAV_LABELS.expenses, path: '/expenses', icon: Receipt },
        { label: 'บิลประจำ', path: '/expenses/recurring-bills', icon: CalendarClock },
        // route อนุญาต role นี้อยู่แล้ว แต่เมนูไม่มี ⇒ MainLayout เด้ง (route-reachability.test.ts)
        { label: 'สินทรัพย์ถาวร', path: '/assets', icon: Landmark },
      ],
    },
    {
      key: 'bm-followup',
      label: 'ติดตาม',
      icon: AlertTriangle,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.overdue, path: '/overdue', icon: AlertTriangle },
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        // คำสั่งเจ้าของ 2026-08-08: หน้าร้าน (BM) ต้องเห็นเมนูยึดคืน — API/route/branch
        // scoping รองรับ BM อยู่แล้ว (#1397: เห็นเฉพาะสาขาตัวเอง) ขาดแค่รายการเมนู
        { label: 'รับเครื่องคืน / ยึดคืน', path: '/repossessions', icon: Lock },
        { label: 'รายงาน', path: '/reports', icon: BarChart3 },
      ],
    },
    // P3-SP5 W5 — BM does NOT have access to /shop/accounting (the API
    // endpoint excludes BRANCH_MANAGER because the report is cross-branch
    // by design, and BM is NOT in CROSS_BRANCH_ROLES). The menu entry
    // that used to live here would 403 on click. Removed.
    // SHOP P&L for BM is deferred to a future per-branch report.
  ],
  bottomNav: [
    { label: NAV_LABELS.home, path: '/', icon: Home },
    { label: 'สต็อก', path: '/stock', icon: Warehouse },
    { label: 'สัญญา', path: '/contracts', icon: FileCheck },
    { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
    { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
  ],
};

/* ── FINANCE_MANAGER — ผจก.การเงิน ───────────────── */

const FINANCE_MANAGER_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'fm-overview',
      label: 'ภาพรวม',
      icon: Home,
      zone: 'fin',
      items: [
        { label: NAV_LABELS.home, path: '/finance-portfolio', icon: CircleDollarSign },
        { label: 'งานของทีม', path: '/todos', icon: CheckSquare },
        { label: 'เวลาทำงานของฉัน', path: '/attendance/me', icon: Timer },
      ],
    },
    {
      key: 'fm-fin-daily',
      label: 'ลูกค้า & สัญญา',
      icon: Users,
      zone: 'fin',
      items: [
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        // ผจก.การเงินเข้า /inbox ได้ (App.tsx roles) และปุ่ม "สร้างลูกค้าจากแชทนี้" พาไป
        // /customers — ถ้าไม่มีรายการนี้ `resolveZoneForPath` คืน null แล้ว MainLayout
        // เด้งกลับ Dashboard พร้อม toast "ไม่มีสิทธิ์" ทั้งที่ API เปิดให้ FM อยู่แล้ว
        // (customers.controller.ts @Roles มี FINANCE_MANAGER). ปักไว้ที่
        // __tests__/cta-reachability.test.ts
        //
        // ปุ่ม "+ เพิ่มลูกค้าใหม่" บนหน้าทะเบียนถูกซ่อนจาก FM (CustomersPage
        // `canCreateCustomer`) เพราะ `POST /customers` ไม่รับ FM ⇒ FM อ่านทะเบียนได้
        // แต่ไม่มีปุ่มที่กดแล้วเด้ง
        { label: 'ลูกค้า', path: '/customers', icon: Users },
        { label: 'ตรวจเครดิต', path: '/credit-checks', icon: ShieldCheck },
      ],
    },
    {
      key: 'fm-shop-ops',
      label: 'งานหน้าร้าน',
      icon: ShoppingCart,
      zone: 'shop',
      items: [
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        { label: NAV_LABELS.payments, path: '/payments', icon: HandCoins },
        { label: 'จัดการอุปกรณ์', path: '/mdm', icon: Smartphone },
        { label: 'พิมพ์สติกเกอร์', path: '/stickers', icon: Tag },
        // route อนุญาต role นี้อยู่แล้ว แต่เดิมไม่มีในเมนู ⇒ MainLayout เด้งกลับ Dashboard
        // พร้อม toast "ไม่มีสิทธิ์" ทั้งที่มีสิทธิ์ (E2E role-access จับไว้ ปักที่ route-reachability.test.ts)
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: NAV_LABELS.prices, path: '/prices', icon: BadgePercent },
        // ก้อน 5 — ผจก.การเงินเห็นภาษีซื้อต่อเครื่องบนใบรับของ (อ่านอย่างเดียว · API เปิดให้อยู่แล้ว)
        { label: 'สั่งซื้อ (PO)', path: '/purchase-orders', icon: ClipboardList },
        // P3-SP5 W6 — SHOP-side accounting (visible to FM in SHOP zone for cross-side overview)
        // Standardized label + icon across all 4 role configs.
        { label: 'บัญชีหน้าร้าน (SHOP)', path: '/shop/accounting', icon: Store },
        // สรุปเงินหน้าร้านรายวัน — ผจก.การเงินเห็นทุกสาขา (สเปค 2026-09-20-shop-tenders-daily-cash)
        { label: 'สรุปเงินรายวัน', path: '/shop/daily-cash', icon: Banknote },
        // เงินสดย่อยหน้าร้าน (ข้อ 20.2 · 2026-10-18) — ผจก.การเงินเติม/คืนได้
        { label: 'เงินสดย่อย', path: '/shop/petty-cash', icon: Wallet },
        IMPORTED_SALES_ITEM,
        // route อนุญาต role นี้อยู่แล้ว แต่เมนูไม่มี ⇒ MainLayout เด้ง (route-reachability.test.ts)
        { label: 'การจอง / มัดจำ', path: '/bookings', icon: CalendarDays },
        { label: 'หลังการขาย', path: '/after-sales', icon: ShieldCheck },
        { label: 'รายการสินค้า', path: '/stock/products', icon: ClipboardList },
        { label: 'ตัดสินค้า', path: '/stock/adjustments', icon: PackageMinus, badgeKey: 'stock-adjustment-pending' },
      ],
    },
    /* โซนบัญชีของ ผจก.การเงิน — โครงเดียวกับ OWNER (PEAK 2026-11-17)
     * ต่างจากเจ้าของแค่: ติดตามหนี้ไม่มี MDM (อยู่โซนร้านของ FM) · ปิดงวดไม่มีงวดบัญชี (OWNER เท่านั้น)
     * ปักที่ __tests__/menu.fin-groups.test.ts + route-reachability.test.ts */
    finRevenueSection,
    {
      key: 'fm-collection',
      label: 'ติดตามหนี้',
      icon: AlertTriangle,
      zone: 'fin',
      items: [
        { label: NAV_LABELS.overdue, path: '/overdue', icon: AlertTriangle },
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        { label: 'รับเครื่องคืน / ยึดคืน', path: '/repossessions', icon: Lock },
      ],
    },
    finExpenseSection,
    assetMenuSection,
    finCashSection,
    finTaxSection,
    finStatementsSection,
    {
      key: 'fm-closing',
      label: 'ปิดงวด & ทุน',
      icon: CalendarDays,
      zone: 'fin',
      // ไม่มี /accounting/periods — เป็น roles={['OWNER']}
      items: [...FIN_CLOSE_HEAD_ITEMS, ...FIN_CLOSE_TAIL_ITEMS],
    },
    {
      key: 'fm-reports',
      label: 'รายงาน',
      icon: BarChart3,
      zone: 'fin',
      items: [...FIN_REPORT_ITEMS, COMMISSIONS_REPORT_ITEM],
    },
  ],
  bottomNav: [
    { label: NAV_LABELS.home, path: '/finance-portfolio', icon: CircleDollarSign },
    { label: 'ค้างชำระ', path: '/overdue', icon: AlertTriangle },
    { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
    { label: 'ชำระ', path: '/payments', icon: HandCoins },
    { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
    { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
  ],
};

/* ── ACCOUNTANT — ฝ่ายบัญชี ─────────────────────────── */

const ACCOUNTANT_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'acc-shop-accounting', label: 'บัญชีหน้าร้าน (SHOP)', icon: Store, zone: 'shop',
      items: [
        { label: 'งบทดลอง + P&L', path: '/shop/accounting', icon: PieChart },
        { label: 'สรุปเงินรายวัน', path: '/shop/daily-cash', icon: Banknote },
        { label: 'เงินสดย่อย', path: '/shop/petty-cash', icon: Wallet },
        IMPORTED_SALES_ITEM,
      ],
    },
    {
      key: 'acc-overview',
      label: 'ภาพรวม',
      icon: Home,
      zone: 'fin',
      items: [
        // /finance-portfolio ต้องอยู่ในเมนู — เป็นปลายทางของ getZoneEntryPathForRole('ACCOUNTANT', 'fin')
        { label: 'ภาพรวม การเงิน', path: '/finance-portfolio', icon: CircleDollarSign },
        { label: 'งานของทีม', path: '/todos', icon: CheckSquare },
        { label: 'เวลาทำงานของฉัน', path: '/attendance/me', icon: Timer },
      ],
    },
    finRevenueSection,
    {
      key: 'acc-collection',
      label: 'ติดตามหนี้',
      icon: AlertTriangle,
      zone: 'fin',
      items: [
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        { label: 'รับเครื่องคืน / ยึดคืน', path: '/repossessions', icon: Lock },
      ],
    },
    finExpenseSection,
    assetMenuSection,
    finCashSection,
    finTaxSection,
    finStatementsSection,
    {
      key: 'acc-close',
      label: 'ปิดงวด & ทุน',
      icon: CalendarDays,
      zone: 'fin',
      // /accounting/periods เป็น ProtectedRoute roles={['OWNER']} ⇒ ไม่ใส่ (route-reachability ทิศ B)
      items: [...FIN_CLOSE_HEAD_ITEMS, ...FIN_CLOSE_TAIL_ITEMS],
    },
    {
      key: 'acc-reports',
      label: 'รายงาน',
      icon: BarChart3,
      zone: 'fin',
      items: [...FIN_REPORT_ITEMS],
    },
    {
      key: 'acc-reference',
      label: 'ข้อมูลอ้างอิง',
      icon: FileSearch,
      zone: 'fin',
      items: [
        // ProtectedRoute ของ 3 หน้านี้อนุญาต ACCOUNTANT อยู่แล้ว แต่ไม่มีในเมนู
        // ⇒ MainLayout เด้งกลับ Dashboard พร้อม toast "ไม่มีสิทธิ์" ทั้งที่มีสิทธิ์
        // (E2E role-access จับไว้ ปักที่ route-reachability.test.ts)
        { label: 'ลูกค้า', path: '/customers', icon: Users },
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: NAV_LABELS.prices, path: '/prices', icon: BadgePercent },
        // ก้อน 5 (Q1) — ฝ่ายบัญชีบันทึก/แก้ใบกำกับภาษีที่มาทีหลังที่ใบรับของ
        { label: 'สั่งซื้อ (PO)', path: '/purchase-orders', icon: ClipboardList },
        { label: 'รายการสินค้า', path: '/stock/products', icon: ClipboardList },
        { label: 'ตัดสินค้า', path: '/stock/adjustments', icon: PackageMinus, badgeKey: 'stock-adjustment-pending' },
        // ย้ายมาจาก "งานประจำวัน" เดิม (2026-11-17) — ไม่ใช่งานบัญชี แต่ route อนุญาต ACC
        { label: 'พิมพ์สติกเกอร์', path: '/stickers', icon: Tag },
        { label: 'การจอง / มัดจำ', path: '/bookings', icon: CalendarDays },
        { label: 'หลังการขาย', path: '/after-sales', icon: ShieldCheck },
      ],
    },
    // acc-doc-config section ลบออก (2026-06-24) — document-config เป็น OWNER-only page
    // (ACC คลิกแล้วเจอ "ไม่มีสิทธิ์"); config อยู่ที่เดียวใน settings (OWNER เท่านั้น)
  ],
  bottomNav: [
    { label: 'ชำระ', path: '/payments', icon: HandCoins },
    { label: 'ใบเสร็จ', path: '/payments?tab=receipts', icon: FileText },
    { label: 'รายจ่าย', path: '/expenses', icon: Receipt },
    { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
  ],
};

/* ── OWNER — เจ้าของ (ทุกเมนู) ─────────────────────── */

const SHOP_HOME_ITEM: MenuItem = { label: 'หน้าหลักหน้าร้าน', path: '/shop/overview', icon: Store };
const OWNER_HOME_ITEM: MenuItem = { label: 'ภาพรวมเจ้าของ', path: '/owner-home', icon: CircleDollarSign };

const OWNER_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'owner-shop-overview',
      label: 'ภาพรวม',
      icon: Store,
      zone: 'shop',
      items: [OWNER_HOME_ITEM, SHOP_HOME_ITEM],
    },
    {
      key: 'owner-overview',
      label: 'ภาพรวม',
      icon: CircleDollarSign,
      zone: 'fin',
      items: [
        OWNER_HOME_ITEM,
        { label: NAV_LABELS.home, path: '/finance-portfolio', icon: CircleDollarSign },
      ],
    },
    {
      key: 'owner-inventory',
      label: 'คลัง & จัดซื้อ',
      icon: Warehouse,
      zone: 'shop',
      // 'ภาพรวมคลัง' อยู่บนสุดเสมอ (คำสั่งเจ้าของ) — เป็นหน้าที่เปิดบ่อยที่สุดของหมวดนี้
      // ที่เหลือเรียงตาม flow ของจริง: ตั้งคู่ค้า → ของเข้า 2 ทาง → ด่านก่อนขึ้นขาย → ของในคลัง
      // 'รอถ่ายรูป' ต้องอยู่ "หลัง" ทั้ง PO และรับซื้อมือสอง เพราะเป็นปลายทาง
      // ร่วมของทั้งสองทาง (po-receiving.service.ts:185 และ trade-in-lifecycle.service.ts:432
      // ต่างก็เขียนสถานะ PHOTO_PENDING) — อย่าย้ายไปแทรกกลาง
      items: [
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: NAV_LABELS.prices, path: '/prices', icon: BadgePercent },
        { label: 'ผู้จัดจำหน่าย', path: '/suppliers', icon: Building2 },
        { label: 'สั่งซื้อ (PO)', path: '/purchase-orders', icon: ClipboardList },
        { label: 'รับซื้อมือสอง', path: '/trade-in', icon: Smartphone },
        { label: 'รอถ่ายรูป', path: '/purchase-orders/qc', icon: Camera, badgeKey: 'qc-pending-count' },
        { label: 'รายการสินค้า', path: '/stock/products', icon: ClipboardList },
        { label: 'ตัดสินค้า', path: '/stock/adjustments', icon: PackageMinus, badgeKey: 'stock-adjustment-pending' },
        { label: 'พิมพ์สติกเกอร์', path: '/stickers', icon: Tag },
      ],
    },
    {
      key: 'owner-sales',
      label: 'ขาย',
      icon: ShoppingCart,
      zone: 'shop',
      items: [
        { label: 'ลงเวลา', path: '/attendance', icon: Clock },
        { label: 'เวลาทำงานของฉัน', path: '/attendance/me', icon: Timer },
        { label: 'ลูกค้า', path: '/customers', icon: Users },
        { label: 'ตรวจเครดิต', path: '/credit-checks', icon: ShieldCheck },
        { label: NAV_LABELS.sales, path: '/pos', icon: ShoppingCart },
        { label: 'การจอง / มัดจำ', path: '/bookings', icon: CalendarDays },
        { label: 'นัดเข้าร้าน', path: '/appointments', icon: CalendarDays },
        { label: NAV_LABELS.contracts, path: '/contracts', icon: FileCheck },
        // route อนุญาต role นี้อยู่แล้ว แต่เดิมไม่มีในเมนู ⇒ MainLayout เด้งกลับ Dashboard
        // พร้อม toast "ไม่มีสิทธิ์" ทั้งที่มีสิทธิ์ (E2E role-access จับไว้ ปักที่ route-reachability.test.ts)
        { label: 'รายการขาย', path: '/sales', icon: TrendingUp },
        // 'สรุปเงินรายวัน' ย้ายไปกลุ่ม 'owner-shop-accounting' (คำสั่งเจ้าของ 2026-09-28)
        // คำสั่งเจ้าของ 2026-09-28: รวมเข้ากลุ่ม "ขาย" (เดิมเป็นกลุ่ม 'owner-aftersales' ที่มีรายการเดียว)
        // — ตำแหน่งเดียวกับเมนูผู้จัดการสาขา (bm-sales)
        { label: 'หลังการขาย', path: '/after-sales', icon: ShieldCheck },
        // คำสั่งเจ้าของ 2026-08-29: ยึดคืนอยู่ zone ไฟแนนซ์ที่เดียว (owner-collection)
        // — กลับคำสั่งเดิม 2026-08-08 ที่ให้ duplicate ไว้ทั้งสอง zone.
        // OWNER ยังเข้าถึงได้ปกติ: resolveZoneForPath เจอ /repossessions ใน zone fin
        // แล้ว MainLayout สลับ sidebar ให้เอง (ไม่เด้ง — เด้งเฉพาะตอนไม่เจอเลยสัก zone)
      ],
    },
    /* ── โซนไฟแนนซ์ — จัดตาม PEAK (2026-11-17) ───────────────────
     * เดิม 9 กลุ่มตามไฟล์ "BESTCHOICE FINANCE" ของเจ้าของ · รอบนี้: งานทวงหนี้แยกออกจากรายรับ ·
     * สมุดรายวัน/บัญชีแยกประเภทอยู่กับงบ · ทุนอยู่กับปิดงวด · ตัดกลุ่มเมนูเดียว
     * (ตั้งค่าเอกสาร/เครื่องมือเชื่อมต่อ/Dunning/ผังบัญชี อยู่ settings ตั้งแต่ dedupe 2026-06-24) */
    finRevenueSection,
    {
      key: 'owner-collection',
      label: 'ติดตามหนี้',
      icon: AlertTriangle,
      zone: 'fin',
      items: [
        { label: NAV_LABELS.overdue, path: '/overdue', icon: AlertTriangle },
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        { label: 'ล็อคเครื่อง (MDM)', path: '/mdm', icon: Lock },
        // คำสั่งเจ้าของ 2026-08-29: ยึดคืนอยู่โซนไฟแนนซ์ที่เดียว — 2026-11-17 ย้ายจากกลุ่มรายรับมากลุ่มนี้ (โซนเดิม)
        { label: 'รับเครื่องคืน / ยึดคืน', path: '/repossessions', icon: Lock },
      ],
    },
    finExpenseSection,
    assetMenuSection,
    finCashSection,
    finTaxSection,
    finStatementsSection,
    {
      key: 'owner-period-close',
      label: 'ปิดงวด & ทุน',
      icon: CalendarDays,
      zone: 'fin',
      items: [
        ...FIN_CLOSE_HEAD_ITEMS,
        { label: 'งวดบัญชี', path: '/accounting/periods', icon: CalendarDays },
        ...FIN_CLOSE_TAIL_ITEMS,
      ],
    },
    {
      key: 'owner-reports',
      label: 'รายงาน',
      icon: BarChart3,
      zone: 'fin',
      items: [...FIN_REPORT_ITEMS, COMMISSIONS_REPORT_ITEM],
    },
    // P3-SP5 W6 — SHOP-side accounting reports
    // Standardized label + Store icon across 4 role configs (OWNER/FM/ACC).
    // BM excluded per W5.
    {
      key: 'owner-shop-accounting',
      label: 'บัญชีหน้าร้าน (SHOP)',
      icon: Store,
      zone: 'shop',
      items: [
        { label: 'งบทดลอง + P&L', path: '/shop/accounting', icon: PieChart },
        // คำสั่งเจ้าของ 2026-09-28: ย้ายมาจากกลุ่ม "ขาย" — ตำแหน่งเดียวกับเมนูฝ่ายบัญชี (acc-shop-accounting)
        { label: 'สรุปเงินรายวัน', path: '/shop/daily-cash', icon: Banknote },
        { label: 'เงินสดย่อย', path: '/shop/petty-cash', icon: Wallet },
        IMPORTED_SALES_ITEM,
      ],
    },
  ],
  bottomNav: [
    { label: NAV_LABELS.home, path: '/finance-portfolio', icon: CircleDollarSign },
    { label: 'รายงาน', path: '/reports', icon: BarChart3 },
    { label: "ติดตามหนี้", path: '/overdue', icon: AlertTriangle },
    { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
    { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' as const },
    { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' as const },
  ],
};

/* ── VIEWER — ผู้ตรวจสอบ Read-only (Owner Q4 2026-05-17) ─
 * Scope per Owner Response Q4: /accounting/*, /audit-logs, /reports/* —
 * external auditor view (CPA / สรรพากร). Backend RolesGuard gates
 * VIEWER via `viewer_role_enabled` SystemConfig flag (PR #1036). The
 * menu mirrors that scope: company-specific reports, no settings gear, no mutating
 * action links. Pages reached via this menu serve read-only data; any
 * action button on them returns 403 via the gated @Roles().
 */
const VIEWER_CONFIG: RoleMenuConfig = {
  sidebar: [
    {
      key: 'viewer-accounting',
      label: 'บัญชี + งบการเงิน',
      icon: PieChart,
      zone: 'fin',
      items: [
        { label: NAV_LABELS.balanceSheet, path: '/finance/balance-sheet', icon: PieChart },
        { label: NAV_LABELS.profitLoss, path: '/profit-loss', icon: PieChart },
        { label: NAV_LABELS.cashFlow, path: '/finance/cash-flow', icon: Banknote },
        { label: NAV_LABELS.equityStatement, path: '/finance/equity-statement', icon: BarChart3 },
      ],
    },
    {
      key: 'viewer-reports',
      label: 'รายงาน',
      icon: BarChart3,
      zone: 'fin',
      items: [
        { label: 'รายงานรวม', path: '/reports', icon: BarChart3 },
        { label: "รายงานลูกหนี้และอายุหนี้", path: '/finance/aging-report', icon: AlertTriangle },
        { label: NAV_LABELS.generalJournal, path: '/finance/general-journal', icon: BookOpen },
        { label: NAV_LABELS.generalLedger, path: '/finance/general-ledger', icon: BookOpen },
        { label: 'รายงานหนี้สูญ', path: '/finance/bad-debt-report', icon: TrendingDown },
        { label: "รายงานลูกหนี้ระหว่างบริษัท", path: '/finance/intercompany-report', icon: Building2 },
        { label: 'ตรวจสอบบัญชี', path: '/financial-audit', icon: ClipboardList },
      ],
    },
    {
      key: 'viewer-shop-accounting',
      label: 'บัญชีหน้าร้าน (SHOP)',
      icon: Store,
      zone: 'shop',
      items: [
        { label: 'งบทดลอง + P&L', path: '/shop/accounting', icon: PieChart },
        { label: 'เงินสดย่อย', path: '/shop/petty-cash', icon: Wallet },
      ],
    },
    {
      key: 'viewer-audit',
      label: 'บันทึกระบบ',
      icon: ScrollText,
      zone: 'fin',
      items: [
        { label: "ประวัติการดำเนินการ", path: '/audit-logs', icon: ScrollText },
      ],
    },
  ],
  bottomNav: [
    { label: 'รายงาน', path: '/reports', icon: BarChart3 },
    { label: 'งบฐานะ', path: '/finance/balance-sheet', icon: PieChart },
    { label: 'กำไรขาดทุน', path: '/profit-loss', icon: PieChart },
    { label: "ประวัติการดำเนินการ", path: '/audit-logs', icon: ScrollText },
  ],
};

// Approved SHOP navigation, 2026-11-23. Reuse each role's existing grants.
for (const [prefix, config] of [
  ['owner', OWNER_CONFIG], ['bm', BRANCH_MANAGER_CONFIG], ['sales', SALES_CONFIG],
  ['fm', FINANCE_MANAGER_CONFIG], ['acc', ACCOUNTANT_CONFIG], ['viewer', VIEWER_CONFIG],
] as const) {
  if (prefix !== 'owner' && prefix !== 'viewer') {
    const shopSection = config.sidebar.find(section => section.zone === 'shop');
    shopSection?.items.unshift(SHOP_HOME_ITEM);
  }
  config.sidebar = groupShopMenu(config.sidebar, prefix);
  for (const section of config.sidebar) {
    section.icon = MENU_GROUP_ICONS[`${section.zone}:${section.label}`] ?? section.icon;
    for (const item of section.items) {
      item.icon = getMenuIcon(item.path, item.icon);
      for (const child of item.children ?? []) child.icon = getMenuIcon(child.path, child.icon);
    }
  }
  for (const item of config.bottomNav) item.icon = getMenuIcon(item.path, item.icon);
}

/* ── Config map ────────────────────────────────────── */

const MENU_CONFIG: Record<string, RoleMenuConfig> = {
  SALES: SALES_CONFIG,
  BRANCH_MANAGER: BRANCH_MANAGER_CONFIG,
  FINANCE_MANAGER: FINANCE_MANAGER_CONFIG,
  ACCOUNTANT: ACCOUNTANT_CONFIG,
  OWNER: OWNER_CONFIG,
  VIEWER: VIEWER_CONFIG,
};

export function getMenuConfig(role: string): RoleMenuConfig {
  return MENU_CONFIG[role] ?? OWNER_CONFIG;
}

/** Map of role → new zone-aware config. Populated in SP1 Task 6. */
const ZONE_CONFIG: Record<string, RoleZoneConfig> = {
  OWNER: {
    zones: ['shop', 'fin'],
    defaultZone: 'shop',
    showSettingsGear: true,
    sections: OWNER_CONFIG.sidebar,
    bottomNav: {
      shop: [
        { label: NAV_LABELS.home, path: '/', icon: Home },
        { label: NAV_LABELS.stock, path: '/stock', icon: Warehouse },
        { label: 'สัญญา', path: '/contracts', icon: FileCheck },
        { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      fin: [
        { label: NAV_LABELS.home, path: '/finance-portfolio', icon: CircleDollarSign },
        { label: 'ค้างชำระ', path: '/overdue', icon: AlertTriangle },
        { label: 'จัดการจดหมาย', path: '/letters', icon: Mail },
        { label: 'ชำระ', path: '/payments', icon: HandCoins },
        { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      // settings-zone mobile bar — aligned with FM/ACC (dedupe 2026-06-24): dropped the
      // config shortcuts (users/entities/branches/ตั้งค่า) that duplicate the settings
      // submenu. Full settings nav via เพิ่มเติม → drawer (รายชื่อผู้ติดต่อ + 9 หมวด).
      settings: [
        // ทางออกต้องอยู่บนบาร์ล่าง ไม่ใช่ซ่อนในลิ้นชัก — บนมือถือลิ้นชักคือที่ที่ต้องเปิดก่อนถึงจะเห็น
        { label: 'ออกจากตั้งค่า', path: '#exit-settings', icon: ArrowLeft, action: 'exit-settings' },
        { label: 'ผู้ติดต่อ', path: '/contacts', icon: BookUser },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
    },
  },
  BRANCH_MANAGER: {
    zones: ['shop', 'fin'],
    defaultZone: 'shop',
    showSettingsGear: false,
    sections: BRANCH_MANAGER_CONFIG.sidebar,
    bottomNav: {
      shop: BRANCH_MANAGER_CONFIG.bottomNav,
      fin: [
        { label: 'ค้างชำระ', path: '/overdue', icon: AlertTriangle },
        { label: 'จดหมาย', path: '/letters', icon: Mail },
        { label: 'รายงาน', path: '/reports', icon: BarChart3 },
        { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      settings: [],
    },
  },
  FINANCE_MANAGER: {
    zones: ['shop', 'fin'],
    defaultZone: 'fin',
    showSettingsGear: true,
    sections: FINANCE_MANAGER_CONFIG.sidebar,
    bottomNav: {
      shop: [
        { label: NAV_LABELS.home, path: '/', icon: Home },
        { label: 'สัญญา', path: '/contracts', icon: FileCheck },
        { label: 'ชำระ', path: '/payments', icon: HandCoins },
        { label: 'แชท', path: '/inbox', icon: MessageSquareMore, badgeKey: 'chat-unread' },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      fin: FINANCE_MANAGER_CONFIG.bottomNav,
      settings: [
        // ทางออกต้องอยู่บนบาร์ล่าง ไม่ใช่ซ่อนในลิ้นชัก — บนมือถือลิ้นชักคือที่ที่ต้องเปิดก่อนถึงจะเห็น
        { label: 'ออกจากตั้งค่า', path: '#exit-settings', icon: ArrowLeft, action: 'exit-settings' },
        { label: 'ผู้ติดต่อ', path: '/contacts', icon: BookUser },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
    },
  },
  SALES: {
    zones: ['shop'],
    defaultZone: 'shop',
    showSettingsGear: false,
    sections: SALES_CONFIG.sidebar,
    bottomNav: {
      shop: SALES_CONFIG.bottomNav,
      fin: [],
      settings: [],
    },
  },
  ACCOUNTANT: {
    zones: ['shop', 'fin'],
    defaultZone: 'fin',
    showSettingsGear: true,
    sections: ACCOUNTANT_CONFIG.sidebar,
    bottomNav: {
      shop: [
        { label: 'บัญชีหน้าร้าน', path: '/shop/accounting', icon: Store },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      fin: ACCOUNTANT_CONFIG.bottomNav,
      settings: [
        // ทางออกต้องอยู่บนบาร์ล่าง ไม่ใช่ซ่อนในลิ้นชัก — บนมือถือลิ้นชักคือที่ที่ต้องเปิดก่อนถึงจะเห็น
        { label: 'ออกจากตั้งค่า', path: '#exit-settings', icon: ArrowLeft, action: 'exit-settings' },
        { label: 'ผู้ติดต่อ', path: '/contacts', icon: BookUser },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
    },
  },
  VIEWER: {
    zones: ['shop', 'fin'],
    defaultZone: 'fin',
    showSettingsGear: false,
    sections: VIEWER_CONFIG.sidebar,
    bottomNav: {
      shop: [
        { label: 'บัญชีหน้าร้าน', path: '/shop/accounting', icon: Store },
        { label: 'เพิ่มเติม', path: '#more', icon: MoreHorizontal, action: 'sidebar' },
      ],
      fin: VIEWER_CONFIG.bottomNav,
      settings: [],
    },
  },
};

// Mobile shortcuts use the same destination glyphs as the full navigation.
for (const config of Object.values(ZONE_CONFIG)) {
  for (const items of Object.values(config.bottomNav)) {
    for (const item of items) item.icon = getMenuIcon(item.path, item.icon);
  }
}

/** Build the settings-zone sidebar from the registry (role-filtered categories).
 *  "รายชื่อผู้ติดต่อ" (the /contacts party-master page) sits as the first item inside
 *  the "ตั้งค่าระบบ" submenu, above the registry categories. */
function buildSettingsZoneSections(role: string): MenuSection[] {
  // ลำดับ + เนื้อหามาจาก settingsNavEntries ชุดเดียวกับที่ Sidebar ใช้วาดเมนูจัดกลุ่ม
  // (/contacts มาก่อน แล้วตามด้วยหมวดตาม registry) — แก้ที่เดียว ไม่มีทางเรียงไม่ตรงกัน
  const entries = settingsNavEntries(role as SettingsRole);
  if (entries.length === 0) return [];
  const settings: MenuSection = {
    key: 'settings',
    label: 'ตั้งค่าระบบ',
    icon: MENU_GROUP_ICONS['settings:ตั้งค่าระบบ'],
    zone: 'settings' as const,
    items: entries.map((e) => ({ label: e.label, path: e.path, icon: e.icon })),
  };
  return [settings];
}

/**
 * Filter sections for the role's current zone.
 * Returns empty array if role/zone combo invalid (caller handles fallback).
 */
export function getSidebarForRole(role: string, currentZone: Zone): MenuSection[] {
  const config = ZONE_CONFIG[role];
  if (!config) return [];
  if (currentZone === 'settings') {
    return config.showSettingsGear ? buildSettingsZoneSections(role) : [];
  }
  if (!config.zones.includes(currentZone)) return [];
  return config.sections.filter((s) => s.zone === currentZone);
}

/** Order zones are searched when resolving which zone owns a path. */
const ZONE_LOOKUP_ORDER: Zone[] = ['shop', 'fin', 'settings'];

/**
 * Find which zone a path belongs to for a role. HASH-AWARE: a menu path like
 * '/settings/accounting#vat' matches on the route pathname (react-router's
 * pathname never includes the hash). Returns null if the path isn't in any of
 * the role's accessible zones (caller decides pass-through vs redirect).
 */
export function resolveZoneForPath(role: string, path: string, preferredZone?: Zone): Zone | null {
  if (role === 'OWNER' && path === '/owner-home/intake') return 'shop';
  if (path === '/settings' || path.startsWith('/settings/') || path.startsWith('/settings#')) {
    const cfg = ZONE_CONFIG[role];
    if (cfg?.showSettingsGear) return 'settings';
  }
  const matches = (menuPath: string) => menuPath === path || menuPath.split('#')[0] === path;
  // Shared pages stay in the chosen company; a fixed /shop or /finance page wins.
  const fixedZone = path.startsWith('/shop/') ? 'shop' : path.startsWith('/finance/') || path === '/finance-portfolio' ? 'fin' : undefined;
  const first = fixedZone ?? preferredZone;
  for (const z of [...(first ? [first] : []), ...ZONE_LOOKUP_ORDER.filter(z => z !== first)]) {
    const sections = getSidebarForRole(role, z);
    const found = sections.some((s) =>
      s.items.some(
        (item) => matches(item.path) || (item.children ?? []).some((c) => matches(c.path)),
      ),
    );
    if (found) return z;
  }
  return null;
}

/**
 * Returns the RoleZoneConfig for a role (or undefined). Used by Sidebar to check pills/gear visibility.
 *
 * ห้ามเช็ค "ยังไม่ตั้งค่าบริษัท" ด้วย `!companies` — array ว่างเป็น truthy ใน JS ทุกคนที่ยังไม่ถูก
 * backfill จึงถูกกรองโซนทิ้งหมดแล้วเจอหน้าจอ "ยังไม่มีสิทธิ์เข้าถึงบริษัท" (เหตุการณ์ 2026-09-08)
 * กฎ "ว่าง = ยังไม่ตั้งค่า → ใช้ค่า default ของ role" อยู่ที่ resolveCompanyAccess ตัวเดียว
 * ซึ่งฝั่ง API (JwtStrategy/EntityScope) เรียกตัวเดียวกัน ทั้งสองฝั่งจึงตัดสินเหมือนกันเสมอ
 */
export function getZoneConfigForRole(role: string, companies?: readonly string[]): RoleZoneConfig | undefined {
  const config = ZONE_CONFIG[role];
  // role ที่ไม่มีเมนูเลย = ไม่มีอะไรให้แสดง — คนละเรื่องกับ "ยังไม่ตั้งค่าบริษัท" จึงยังคืน undefined
  if (!config) return undefined;
  const granted = resolveCompanyAccess(role, companies).accessible;
  // conjunct `sections.some(...)` ห้ามตัดออก: BRANCH_MANAGER มีสิทธิ์ตามบริษัทก็จริงแต่ไม่มี
  // section โซน fin เลย ถ้าตัดจะได้ pill 'งานการเงิน' ที่กดแล้วเจอ sidebar ว่าง
  const zones = config.zones.filter(z => z !== 'settings' &&
    config.sections.some(section => section.zone === z) &&
    granted.includes(WORK_COMPANY[z]));
  return { ...config, zones, defaultZone: zones.includes(config.defaultZone) ? config.defaultZone : zones[0] ?? config.defaultZone };
}

/** Landing route for each zone — used by LoginPage + PillSwitcher to pick where to navigate. */
export const ZONE_LANDING: Record<Zone, string> = {
  shop: '/',
  fin: '/finance-portfolio',
  settings: '/settings',
};

/** Store the work company on the destination so shared routes survive Back/Forward. */
export function getWorkZoneHref(path: string, zone: 'shop' | 'fin'): string {
  const url = new URL(path, 'http://workspace.invalid');
  url.searchParams.set('zone', zone);
  url.searchParams.delete('company');
  return url.pathname + url.search + url.hash;
}

/** Landing path for a role on first login — based on the role's defaultZone. */
export function getLandingPathForRole(role: string): string {
  const config = ZONE_CONFIG[role];
  if (!config) return '/';
  // ผ่าน getZoneEntryPathForRole ไม่ใช่ ZONE_LANDING ตรง ๆ — VIEWER มี defaultZone = 'fin'
  // แต่ไม่มี '/finance-portfolio' ในเมนูตัวเอง (และ route ก็ไม่อนุญาต) ⇒ ล็อกอินเสร็จจะเจอ
  // toast 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้' แล้วถูกเด้งกลับ '/'
  // ACCOUNTANT เคยมีอาการเดียวกันแต่แก้ที่ต้นเหตุแล้ว (เพิ่ม /finance-portfolio เข้าเมนู
  // acc-overview) — route อนุญาต ACC อยู่แล้ว ทางเลี่ยงนี้จึงเหลือไว้เพื่อ VIEWER
  return getZoneEntryPathForRole(role, config.defaultZone);
}

/**
 * Paths ที่ทุก role เข้าถึงได้และไม่สังกัดโซนไหน (Dashboard) — ใช้ร่วมกันระหว่าง
 * MainLayout (กัน toast "ไม่มีสิทธิ์" ผี) และ getZoneEntryPathForRole (เลือกปลายทางที่ปลอดภัย).
 * ต้องเป็นแหล่งเดียว ไม่งั้นสองที่เชื่อคนละเรื่องแล้วผู้ใช้โดนเด้ง.
 */
export const COMMON_PATHS = new Set<string>(['/']);

/**
 * ปลายทางที่ "ปลอดภัย" เมื่อพา role กลับเข้าโซนหนึ่ง.
 *
 * ห้ามใช้ ZONE_LANDING ตรง ๆ: role ที่ landing ของโซนไม่อยู่ในเมนูตัวเอง (เช่น VIEWER ที่ defaultZone = 'fin'
 * แต่ไม่มี '/finance-portfolio' ในเมนู) ⇒ resolveZoneForPath คืน null ⇒ MainLayout ยิง toast
 * 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้' แล้วเด้งกลับ '/'. เลือกรายการแรกของเมนู role เองแทน.
 * (ACCOUNTANT มี /finance-portfolio ในเมนูแล้ว กลุ่ม acc-overview — fallback นี้เหลือไว้สำหรับ role อย่าง VIEWER)
 */
export function getZoneEntryPathForRole(role: string, zone: Zone): string {
  if (zone === 'shop' && (role === 'ACCOUNTANT' || role === 'VIEWER')) return '/shop/accounting';
  const landing = ZONE_LANDING[zone];
  if (COMMON_PATHS.has(landing) || resolveZoneForPath(role, landing) === zone) return landing;
  const first = getSidebarForRole(role, zone)[0]?.items[0];
  return first ? first.path.split('#')[0] : landing;
}

/* ── Chat visibility per role ──────────────────────── */

const CHAT_VISIBLE_ROLES = new Set(['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES']);

export function isChatVisibleForRole(role: string): boolean {
  return CHAT_VISIBLE_ROLES.has(role);
}
