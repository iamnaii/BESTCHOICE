import { Link } from 'react-router';
import { ChevronLeft, User } from '@/lib/icons';
import { shopInfo } from '@/lib/copy';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';

/** ลิงก์ในประโยค (ยกเว้นเกณฑ์ 44px ของ WCAG — ลิงก์ในข้อความ) */
export const PORTAL_INLINE_LINK =
  'font-semibold text-brand-green-dark underline underline-offset-4 hover:text-primary';

/** ลิงก์เดี่ยว — พื้นที่กด ≥ 44px */
export const PORTAL_ACTION_LINK =
  'inline-flex min-h-11 items-center gap-1.5 font-head text-sm font-semibold leading-snug text-brand-green-dark hover:text-primary';

export function PhoneLink({ phone }: { phone: { display: string; href: string } }) {
  return (
    <a href={phone.href} className={PORTAL_INLINE_LINK}>
      {phone.display}
    </a>
  );
}

export function PortalBackLink() {
  return (
    <Link to="/contract" className={PORTAL_ACTION_LINK}>
      <ChevronLeft className="size-4" aria-hidden="true" />
      {portalCopy.backToContract}
    </Link>
  );
}

export function ProfileLink() {
  return (
    <Link to="/contract/profile" className={PORTAL_ACTION_LINK}>
      <User className="size-4" aria-hidden="true" />
      {portalCopy.home.profileLink}
    </Link>
  );
}

/** "เครื่องมีปัญหา? ทัก LINE @bestchoice หรือโทร 095-567-8887" — เรื่องเครื่อง = เบอร์หน้าร้าน (คำตัดสินเจ้าของ ①) */
export function DeviceHelp() {
  const c = portalCopy.devices;
  return (
    <p className="text-sm leading-snug text-muted-foreground">
      {c.helpLead}{' '}
      <a
        href={shopInfo.lineUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={PORTAL_INLINE_LINK}
      >
        {shopInfo.lineHandle}
      </a>{' '}
      {c.helpMid} <PhoneLink phone={PORTAL_PHONES.shop} />
    </p>
  );
}
