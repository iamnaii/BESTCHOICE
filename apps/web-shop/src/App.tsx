import { lazy, useEffect, type ReactNode } from 'react';
import { Routes, Route, useLocation, useParams, Navigate } from 'react-router';
import { trackPageView } from './lib/tracking';
import { syncAnalyticsForRoute } from './lib/analytics';
import { isPortalPagePath } from './lib/portal-paths';
import { ScrollToTop } from './components/ScrollToTop';
import ConsentUi from './components/consent/ConsentUi';
import { PortalGate, PortalSuspense } from './components/contract/PortalGate';
import HomePage from './pages/HomePage';
import CatalogPage from './pages/CatalogPage';
import ProductRoute from './pages/ProductRoute';
import HowItWorksPage from './pages/HowItWorksPage';
import ShippingPage from './pages/ShippingPage';
import ReturnsPage from './pages/ReturnsPage';
import PrivacyPage from './pages/PrivacyPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import OrdersPage from './pages/OrdersPage';
import OrderDetailPage from './pages/OrderDetailPage';
import AccountPage from './pages/account/AccountPage';
import AddressBookPage from './pages/account/AddressBookPage';
import PromotionsPage from './pages/PromotionsPage';
import InstallmentTermsPage from './pages/InstallmentTermsPage';
import SellLandingPage from './pages/sell/SellLandingPage';
import SellQuotePage from './pages/sell/SellQuotePage';
import SellStatusPage from './pages/sell/SellStatusPage';
import LoginPage from './pages/auth/LoginPage';
import LineCallbackPage from './pages/auth/LineCallbackPage';
import InstallmentLopburiPage from './pages/landing/InstallmentLopburiPage';
import UsedIphoneLopburiPage from './pages/landing/UsedIphoneLopburiPage';
import NoCreditCardPage from './pages/landing/NoCreditCardPage';
import NotFoundPage from './pages/NotFoundPage';

// CRM ก้อน 3 — หน้า "สัญญาของฉัน" (lazy · ไม่ prerender · noindex · ไม่อยู่ใน sitemap/llms.txt)
const VerifyPage = lazy(() => import('./pages/contract/VerifyPage'));
const ContractHomePage = lazy(() => import('./pages/contract/ContractHomePage'));
const PayPage = lazy(() => import('./pages/contract/PayPage'));
const EarlyPayoffPage = lazy(() => import('./pages/contract/EarlyPayoffPage'));
const HistoryPage = lazy(() => import('./pages/contract/HistoryPage'));
const ReceiptsPage = lazy(() => import('./pages/contract/ReceiptsPage'));
const WarrantyPage = lazy(() => import('./pages/contract/WarrantyPage'));
const ProfilePage = lazy(() => import('./pages/contract/ProfilePage'));

/** หน้าที่ต้องมี session หน้าร้าน (cookie `__session`) */
function portal(page: ReactNode) {
  return (
    <PortalSuspense>
      <PortalGate>{page}</PortalGate>
    </PortalSuspense>
  );
}

function RedirectPreserveSearch({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={{ pathname: to, search: location.search }} replace />;
}

function RedirectWithId({ base }: { base: string }) {
  const { id } = useParams();
  const location = useLocation();
  return <Navigate to={{ pathname: `${base}/${id ?? ''}`, search: location.search }} replace />;
}

function RouteTracker() {
  const location = useLocation();
  useEffect(() => {
    const reloading = syncAnalyticsForRoute(location.pathname);
    // CRM ก้อน 3 — หน้า "สัญญาของฉัน" ไม่นับสถิติหน้าร้าน (คำตัดสินเจ้าของ 30 พ.ย. 2026)
    // กำลัง reload (ออกจากหน้าสัญญา) = ไม่นับใน document เดิม — document ใหม่นับเอง
    if (!reloading && !isPortalPagePath(location.pathname)) trackPageView(location.pathname);
  }, [location.pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <RouteTracker />
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/products" element={<CatalogPage />} />
        {/* UUID = หน้าเครื่อง · อื่น = หน้ารุ่น /products/<slug> (ข้อ 9) — sitemap/prerender มีหน้ารุ่นด้วย */}
        <Route path="/products/:id" element={<ProductRoute />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/shipping" element={<ShippingPage />} />
        <Route path="/returns" element={<ReturnsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:orderNumber" element={<OrderDetailPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/account/addresses" element={<AddressBookPage />} />
        <Route path="/promotions" element={<PromotionsPage />} />
        <Route path="/installment-terms" element={<InstallmentTermsPage />} />
        <Route path="/sell" element={<SellLandingPage />} />
        <Route path="/sell/quote" element={<SellQuotePage />} />
        <Route path="/sell/:id" element={<SellStatusPage />} />
        {/* ลิงก์เก่าทุกเส้น (LINE/โฆษณา/bookmark) — ส่งต่อ query string (utm) ด้วย */}
        <Route path="/buyback" element={<RedirectPreserveSearch to="/sell" />} />
        <Route path="/buyback/quote" element={<RedirectPreserveSearch to="/sell/quote" />} />
        <Route path="/buyback/submit" element={<RedirectPreserveSearch to="/sell/quote" />} />
        <Route path="/buyback/:id" element={<RedirectWithId base="/sell" />} />
        <Route path="/trade-in" element={<RedirectPreserveSearch to="/sell" />} />
        <Route path="/trade-in/submit" element={<RedirectPreserveSearch to="/sell/quote" />} />
        <Route path="/trade-in/:id" element={<RedirectWithId base="/sell" />} />
        {/* ร้านขายผ่านแชท/โทรเท่านั้น (คำสั่งเจ้าของ 2026-08-31) — ตะกร้า ชำระเงิน สมัครผ่อน และ
            ออมดาวน์ ถูกถอดแล้ว ลิงก์เก่าพาไปหน้าที่ยังใช้ได้แทนหน้า "ไม่พบหน้านี้"
            `/apply/status` กับ `/apply/success/*` ต้องประกาศแยก ไม่งั้นจะตกไปที่ `/apply/:id`
            แล้วกลายเป็น /products/status */}
        <Route path="/cart" element={<RedirectPreserveSearch to="/products" />} />
        <Route path="/checkout/*" element={<RedirectPreserveSearch to="/products" />} />
        <Route path="/apply" element={<RedirectPreserveSearch to="/how-it-works" />} />
        <Route path="/apply/status" element={<RedirectPreserveSearch to="/how-it-works" />} />
        <Route path="/apply/success/*" element={<RedirectPreserveSearch to="/how-it-works" />} />
        <Route path="/apply/:id" element={<RedirectWithId base="/products" />} />
        <Route path="/saving-plan/*" element={<RedirectPreserveSearch to="/how-it-works" />} />
        <Route path="/account/saving-plans" element={<RedirectPreserveSearch to="/account" />} />
        {/* Landing เจาะคำค้นท้องถิ่น (SEO/AI) — เพิ่ม route ที่นี่ต้องอัป sitemap.xml,
            prerender ROUTES และ llms.txt คู่กันเสมอ */}
        <Route path="/ผ่อนไอโฟนลพบุรี" element={<InstallmentLopburiPage />} />
        <Route path="/iphone-มือสอง-ลพบุรี" element={<UsedIphoneLopburiPage />} />
        <Route path="/ผ่อนมือถือไม่ใช้บัตรเครดิต" element={<NoCreditCardPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/line-callback" element={<LineCallbackPage />} />
        {/* CRM ก้อน 3 — สัญญาของฉัน: path ตัวอักษรตรง (tools/typography-audit อ่าน) · ห้ามใส่ใน sitemap/prerender/llms.txt */}
        <Route
          path="/contract/verify"
          element={
            <PortalSuspense>
              <VerifyPage />
            </PortalSuspense>
          }
        />
        <Route path="/contract" element={portal(<ContractHomePage />)} />
        <Route path="/contract/pay" element={portal(<PayPage />)} />
        <Route path="/contract/early-payoff" element={portal(<EarlyPayoffPage />)} />
        <Route path="/contract/history" element={portal(<HistoryPage />)} />
        <Route path="/contract/receipts" element={portal(<ReceiptsPage />)} />
        <Route path="/contract/warranty" element={portal(<WarrantyPage />)} />
        <Route path="/contract/profile" element={portal(<ProfilePage />)} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <ConsentUi />
    </>
  );
}
