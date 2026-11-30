import { Link } from 'react-router';
import { FacebookLogo, MessageCircle, TiktokLogo, MapPin, Phone } from '@/lib/icons';
import { copy, shopInfo } from '@/lib/copy';
import { useConsentUi } from '@/components/consent/useConsentUi';

const SERVICE_LINKS = [
  { to: '/products', label: 'สินค้าทั้งหมด' },
  { to: '/sell', label: 'ขาย/เทิร์น iPhone' },
  { to: '/promotions', label: 'โปรโมชัน' },
  { to: '/how-it-works', label: 'วิธีผ่อน' },
];

const POLICY_LINKS = [
  { to: '/installment-terms', label: 'เงื่อนไขการผ่อน' },
  { to: '/shipping', label: copy.shipping.pageTitle },
  { to: '/returns', label: 'การเปลี่ยนเครื่อง/ประกัน' },
  { to: '/about', label: 'เกี่ยวกับเรา' },
  { to: '/privacy', label: 'นโยบายความเป็นส่วนตัว' },
  // ลิงก์ landing เจาะคำค้น — ให้ crawler เดินถึงจากทุกหน้า
  { to: '/ผ่อนไอโฟนลพบุรี', label: 'ผ่อน iPhone ลพบุรี' },
  { to: '/iphone-มือสอง-ลพบุรี', label: 'iPhone มือ 2 ลพบุรี' },
  { to: '/ผ่อนมือถือไม่ใช้บัตรเครดิต', label: 'ผ่อนไม่ใช้บัตรเครดิต' },
];

const socialCls =
  'size-11 rounded-full bg-white/10 ring-1 ring-inset ring-white/15 grid place-items-center ' +
  'text-white/75 transition-colors';

/**
 * `clearFloatingContact`: on phones the round chat button floats 80–136px above the
 * bottom edge, on the left. Scrolled to the very end, that is exactly where the
 * last left-aligned line of the "ติดต่อเรา" column (opening hours) lands, so the
 * button covers it. The extra gap above the © row lifts every column above the
 * button while the © row stays in the free strip below it. md+ is unaffected
 * (the button sits 24–80px from the bottom there, beside the centred © text).
 */
export default function ShopFooter({
  clearFloatingContact = false,
}: {
  clearFloatingContact?: boolean;
}) {
  const openSettings = useConsentUi((s) => s.openSettings);
  return (
    <footer className="mt-12 bg-ink text-white/85">
      <div className="container mx-auto max-w-7xl px-4 md:px-6 pt-12 pb-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2">
              <span className="size-9 rounded-xl bg-white grid place-items-center overflow-hidden">
                <img src="/logo-icon.svg" alt="" className="size-7" aria-hidden />
              </span>
              {/* Guide footer wordmark: BEST in white, CHOICE in the mint. */}
              <span className="font-brand text-base font-bold italic">
                <span className="text-white">BEST</span>
                <span className="text-emerald-400">CHOICE</span>
              </span>
            </div>
            <p className="mt-4 text-sm leading-snug text-white/75">
              ร้านขาย iPhone มือ 1 และมือ 2 ที่ลพบุรี ผ่อนได้ด้วยบัตรประชาชนใบเดียว
              เครื่องผ่านตรวจ 30 จุดทุกเครื่อง
            </p>
            <div className="mt-5 flex gap-2.5">
              <a
                href={shopInfo.facebookPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className={`${socialCls} hover:bg-[#1877F2] hover:text-white hover:ring-[#1877F2]`}
              >
                <FacebookLogo className="size-5" aria-hidden />
              </a>
              <a
                href={shopInfo.lineUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LINE"
                className={`${socialCls} hover:bg-line-app hover:text-white hover:ring-line-app`}
              >
                <MessageCircle className="size-5" aria-hidden />
              </a>
              <a
                href={shopInfo.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="TikTok"
                className={`${socialCls} hover:bg-white hover:text-ink hover:ring-white`}
              >
                <TiktokLogo className="size-5" aria-hidden />
              </a>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-white">บริการ</h3>
            <ul className="mt-4 space-y-2.5 text-sm leading-snug">
              {SERVICE_LINKS.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-white/75 hover:text-white transition-colors">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-white">ข้อมูล</h3>
            <ul className="mt-4 space-y-2.5 text-sm leading-snug">
              {POLICY_LINKS.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-white/75 hover:text-white transition-colors">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-white">ติดต่อเรา</h3>
            <ul className="mt-4 space-y-3 text-sm leading-snug text-white/75">
              <li className="flex gap-2.5">
                <Phone className="size-4 mt-0.5 shrink-0" aria-hidden />
                <a href={shopInfo.phoneHref} className="hover:text-white transition-colors">
                  {shopInfo.phoneDisplay}
                </a>
              </li>
              <li className="flex gap-2.5">
                <MessageCircle className="size-4 mt-0.5 shrink-0" aria-hidden />
                <a
                  href={shopInfo.lineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors"
                >
                  LINE {shopInfo.lineHandle}
                </a>
              </li>
              <li className="flex gap-2.5">
                <MapPin className="size-4 mt-0.5 shrink-0" aria-hidden />
                <span>{shopInfo.hours}</span>
              </li>
            </ul>
          </div>
        </div>

        <div
          className={`${clearFloatingContact ? 'mt-18 md:mt-10' : 'mt-10'} border-t border-white/15 pt-6 text-center text-xs text-white/75 leading-snug`}
        >
          {/* ชื่อบริษัท + เลขทะเบียน (ร่างข้อความ 28 พ.ย. ข้อ F · อนุมัติ 30 พ.ย.) */}
          {/* ตัดบรรทัดได้เฉพาะระหว่างช่วง — ไม่ให้ชื่อบริษัทขาดกลางคำบนมือถือ */}
          <span className="whitespace-nowrap">© 2026 {shopInfo.name}</span>
          {' · '}
          <span className="whitespace-nowrap">ดำเนินการโดย {shopInfo.legalName}</span>{' '}
          <span className="whitespace-nowrap">เลขทะเบียน {shopInfo.registrationNumber}</span>
          {' · '}
          <button
            type="button"
            onClick={openSettings}
            className="inline-flex min-h-6 items-center px-1 underline hover:text-white"
          >
            ตั้งค่าคุกกี้
          </button>
        </div>
      </div>
    </footer>
  );
}
