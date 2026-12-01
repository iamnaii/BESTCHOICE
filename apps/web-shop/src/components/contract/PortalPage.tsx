import type { ReactNode } from 'react';
import ShopLayout from '@/components/layout/ShopLayout';
import { Container } from '@/components/layout/Container';
import { usePageMeta } from '@/hooks/usePageMeta';
import { Loader2 } from '@/lib/icons';
import { portalCopy } from '@/lib/portal-copy';
import { PortalBackLink } from './PortalLinks';

interface PortalPageProps {
  /** ชื่อแท็บ (`<title>`) */
  title: string;
  /** หัวข้อ h1 — ไม่ส่ง = หน้า render h1 เอง */
  heading?: string;
  eyebrow?: string;
  lead?: ReactNode;
  /** ลิงก์ "สัญญาของฉัน" กลับหน้าหลักของสัญญา */
  back?: boolean;
  children: ReactNode;
}

/**
 * CRM ก้อน 3 — โครงทุกหน้าของ "สัญญาของฉัน": noindex (ไม่ขึ้น Google) · ไม่มีปุ่ม LINE ลอยบนมือถือ ·
 * ความกว้างอ่านง่ายบนมือถือ (mockup 390px)
 */
export function PortalPage({ title, heading, eyebrow, lead, back, children }: PortalPageProps) {
  usePageMeta(title, undefined, { noindex: true });
  return (
    <ShopLayout mobileFloatingContact={false}>
      <Container narrow className="space-y-6 py-6 leading-snug md:py-10">
        {back && <PortalBackLink />}
        {(eyebrow || heading || lead) && (
          <header className="space-y-2">
            {eyebrow && (
              <p className="font-head text-sm font-semibold text-brand-green-dark">{eyebrow}</p>
            )}
            {heading && <h1 className="font-head text-2xl font-bold text-primary">{heading}</h1>}
            {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
          </header>
        )}
        {children}
      </Container>
    </ShopLayout>
  );
}

export function PortalLoading() {
  return (
    <div role="status" className="flex justify-center py-16">
      <Loader2 className="size-8 animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">{portalCopy.loading}</span>
    </div>
  );
}

export function PortalLoadingPage() {
  return (
    <PortalPage title={portalCopy.titles.home}>
      <PortalLoading />
    </PortalPage>
  );
}
