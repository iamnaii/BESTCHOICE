import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Menu, Search, User, X } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { shopInfo } from '@/lib/copy';
import { showContractMenuBadge } from '@/lib/contract-menu-badge';

interface NavLink {
  to: string;
  label: string;
  /** ป้ายข้อความเล็กหลังชื่อ (เมนูหลักต้องไม่มีไอคอน — navigation-icons.test) */
  badge?: string;
  /** ป้ายแสดงเมื่อไร (ไม่ระบุ = แสดงตลอด) */
  badgeShown?: (now: Date) => boolean;
  /** หน้า "สัญญาของฉัน" โหลดหน้าใหม่ทั้งหน้า — ตัวติดตามโฆษณาที่โหลดบนหน้าร้านไม่ติดไป (CRM ก้อน 3) */
  reloadDocument?: boolean;
}

const NAV_LINKS: NavLink[] = [
  { to: '/', label: 'หน้าหลัก' },
  { to: '/products', label: 'สินค้าทั้งหมด' },
  { to: '/sell', label: 'ขาย/เทิร์น iPhone' },
  { to: '/promotions', label: 'โปรโมชัน' },
  { to: '/how-it-works', label: 'วิธีผ่อน' },
  {
    to: '/contract',
    label: 'สัญญาของฉัน',
    badge: 'ใหม่',
    badgeShown: showContractMenuBadge,
    reloadDocument: true,
  },
  { to: '/contact', label: 'ติดต่อ' },
];

/** ข้อความป้ายของเมนูนี้ ณ เวลา `now` · null = ไม่แสดง */
function navBadge(link: NavLink, now: Date): string | null {
  if (!link.badge) return null;
  return !link.badgeShown || link.badgeShown(now) ? link.badge : null;
}

/** ป้ายหลังชื่อเมนู พร้อมช่องว่างจริงข้างหน้า (ชื่อที่โปรแกรมอ่านหน้าจออ่าน = "สัญญาของฉัน ใหม่") · null = ไม่แสดงอะไร */
function NavBadge({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <>
      {' '}
      <span className="inline-flex items-center rounded-full bg-promo px-1.5 py-0.5 align-middle font-head text-[0.6875rem] font-bold leading-snug text-promo-foreground">
        {text}
      </span>
    </>
  );
}

/**
 * White bar with a hairline bottom border (guide §3 point 1): ink text,
 * active link in the deep green with a mint underline, and one deep-green
 * capsule on the right as THE action — it stays the only solid element so
 * it reads as the action without competing with the product cards below.
 */
export default function ShopHeader() {
  const now = new Date();
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const nav = useNavigate();
  const location = useLocation();

  // Close both overlays whenever the route changes.
  useEffect(() => {
    setSearchOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen && !menuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setMenuOpen(false);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [searchOpen, menuOpen]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    // Backend ListProductsDto caps search at 60 chars — clamp instead of 400.
    const q = query.trim().slice(0, 60);
    if (!q) return;
    setSearchOpen(false);
    setQuery('');
    nav(`/products?search=${encodeURIComponent(q)}#catalog`);
  }

  const iconBtn =
    'size-11 inline-flex items-center justify-center shrink-0 rounded-full text-foreground/70 hover:bg-muted hover:text-primary transition-colors';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-border">
      <div className="container mx-auto max-w-7xl px-4 md:px-6 py-2.5 flex items-center gap-2 md:gap-4">
        <button
          type="button"
          aria-label={menuOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
          aria-expanded={menuOpen}
          className={cn(iconBtn, 'lg:hidden')}
          onClick={() => {
            setMenuOpen((o) => !o);
            setSearchOpen(false);
          }}
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <Link
          to="/"
          className="flex items-center gap-2 shrink-0"
          aria-label={`${shopInfo.shortName} หน้าหลัก`}
        >
          <span className="size-8 rounded-xl bg-muted grid place-items-center overflow-hidden">
            <img src="/logo-icon.svg" alt="" className="size-6" aria-hidden />
          </span>
          {/* Wordmark split per the logo: BEST in charcoal, CHOICE in the brand green. */}
          <span className="font-brand text-[15px] font-bold italic">
            <span className="text-zinc-700">BEST</span>
            <span className="text-emerald-500">CHOICE</span>
          </span>
        </Link>

        {/* Mint underline grows on hover; active link sits in the deep green
            with a full mint underline (guide nav treatment). */}
        <nav className="hidden lg:flex items-center gap-3 xl:gap-5 font-head text-sm font-medium">
          {NAV_LINKS.map((l) => {
            const active =
              l.to === '/' ? location.pathname === '/' : location.pathname.startsWith(l.to);
            return (
              <Link
                key={l.to}
                to={l.to}
                reloadDocument={l.reloadDocument}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative py-1 leading-snug transition-colors',
                  'after:absolute after:left-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-primary after:transition-[width] after:duration-200',
                  active
                    ? 'text-primary font-semibold after:w-full'
                    : 'text-foreground/80 hover:text-primary after:w-0 hover:after:w-full',
                )}
              >
                {l.label}
                <NavBadge text={navBadge(l, now)} />
              </Link>
            );
          })}
        </nav>

        <div className="flex-1" />

        <button
          type="button"
          aria-label="ค้นหา"
          aria-expanded={searchOpen}
          className={iconBtn}
          onClick={() => {
            setSearchOpen((o) => !o);
            setMenuOpen(false);
          }}
        >
          <Search className="w-5 h-5" />
        </button>
        {/* ไอคอนตะกร้าถูกถอด 2026-08-31: ร้านปิดจ๊อบผ่านแชท/โทร · หน้าตะกร้า/ชำระเงินถูกถอด
            2026-09-28 ลิงก์เก่า /cart เด้งไป /products (ดู App.tsx) */}
        <Link to="/account" aria-label="บัญชี" className={cn(iconBtn, 'hidden sm:inline-flex')}>
          <User className="w-5 h-5" />
        </Link>

        <Link
          to="/how-it-works"
          className="hidden md:inline-flex h-11 items-center rounded-full bg-ink px-5 font-head text-sm font-semibold text-ink-foreground hover:bg-navy-900 transition-colors whitespace-nowrap leading-snug"
        >
          เช็คยอดผ่อนทันที
        </Link>
      </div>

      {searchOpen && (
        <div className="border-t border-border bg-white">
          <form
            onSubmit={submitSearch}
            className="container mx-auto max-w-7xl px-4 md:px-6 py-3 flex gap-2"
          >
            <label htmlFor="shop-header-search" className="sr-only">
              ค้นหาสินค้า
            </label>
            <input
              id="shop-header-search"
              ref={searchInputRef}
              type="search"
              name="q"
              autoComplete="off"
              spellCheck={false}
              value={query}
              maxLength={60}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหารุ่น เช่น iPhone 15…"
              className="min-w-0 flex-1 h-11 px-4 rounded-full bg-white border border-border text-base leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              type="submit"
              className="h-11 px-4 rounded-full bg-ink text-ink-foreground font-head text-sm font-semibold hover:bg-navy-900 transition-colors leading-snug"
            >
              ค้นหา
            </button>
          </form>
        </div>
      )}

      {menuOpen && (
        <nav aria-label="เมนูหลัก" className="lg:hidden border-t border-border bg-white">
          <ul className="container mx-auto max-w-7xl px-4 md:px-6 py-1">
            {NAV_LINKS.map((l) => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  reloadDocument={l.reloadDocument}
                  className="block py-3 font-head text-base leading-snug text-foreground/80 hover:text-primary border-b border-border last:border-0"
                  onClick={() => setMenuOpen(false)}
                >
                  {l.label}
                  <NavBadge text={navBadge(l, now)} />
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/how-it-works"
                onClick={() => setMenuOpen(false)}
                className="my-3 flex h-12 items-center justify-center rounded-full bg-ink text-ink-foreground font-head text-base font-semibold leading-snug"
              >
                เช็คยอดผ่อนทันที
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
