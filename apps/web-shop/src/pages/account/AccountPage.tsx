import { Link, Navigate } from 'react-router';
import { BadgeCheck, FileText, LogOut, MapPin, Package } from '@/lib/icons';
import ShopLayout from '@/components/layout/ShopLayout';
import { useAuth } from '@/hooks/useAuth';
import { CategoryHero, Card, CardBody, Container, LoadingState, Stack } from '@/components';

interface HubItem {
  to?: string;
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  /** บรรทัดเล็กใต้ชื่อ */
  hint?: string;
  /** โหลดหน้าใหม่ทั้งหน้า (หน้า "สัญญาของฉัน" — CRM ก้อน 3) */
  reloadDocument?: boolean;
}

export default function AccountPage() {
  const { customer, logout, hydrating } = useAuth();
  // Wait for sessionStorage hydration — otherwise a hard refresh on /account
  // bounces a logged-in customer to /login before the token is restored.
  if (hydrating) {
    return (
      <ShopLayout>
        <Container>
          <div className="py-10">
            <LoadingState variant="list" rows={3} />
          </div>
        </Container>
      </ShopLayout>
    );
  }
  if (!customer) {
    return <Navigate to="/login?returnTo=/account" replace />;
  }

  const hubs: HubItem[] = [
    {
      to: '/contract',
      label: 'สัญญาและค่างวด',
      hint: 'ยืนยันด้วยเบอร์โทรครั้งแรก',
      icon: <FileText className="size-6" />,
      reloadDocument: true,
    },
    { to: '/orders', label: 'ออเดอร์', icon: <Package className="size-6" /> },
    { to: '/account/addresses', label: 'ที่อยู่', icon: <MapPin className="size-6" /> },
    // "ใบสมัครผ่อน" → /apply ถูกลบ 2026-08-31: ไม่มี route นั้นจริง (มีแต่
    // /apply/:productId, /apply/status) กดแล้ว 404 — และร้านปิดจ๊อบผ่านแชทแล้ว
    { label: 'ออกจากระบบ', icon: <LogOut className="size-6" />, onClick: logout },
  ];

  return (
    <ShopLayout>
      <CategoryHero title={customer.name ?? 'บัญชีของฉัน'} />
      <Container>
        <div className="py-6 md:py-8">
          <Stack gap={6}>
            <Card variant="elevated" className="bg-muted">
              <CardBody>
                <div className="flex items-center gap-3 leading-snug">
                  <div className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <BadgeCheck className="size-6" />
                  </div>
                  <div>
                    <div className="text-sm text-foreground">คะแนนสะสม</div>
                    <div className="leading-snug">
                      <span className="text-3xl font-bold text-primary num">
                        {customer.loyaltyBalance ?? 0}
                      </span>
                      <span className="ml-1 text-sm text-foreground">คะแนน</span>
                    </div>
                  </div>
                </div>
              </CardBody>
            </Card>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {hubs.map((h) =>
                h.to ? (
                  <Card key={h.label} variant="interactive">
                    <Link
                      to={h.to}
                      reloadDocument={h.reloadDocument}
                      className="flex flex-col items-center gap-2 p-4 leading-snug"
                    >
                      <span className="text-emerald-500">{h.icon}</span>
                      <span className="text-sm font-medium text-foreground">{h.label}</span>
                      {h.hint && (
                        <span className="text-center text-xs text-muted-foreground">{h.hint}</span>
                      )}
                    </Link>
                  </Card>
                ) : (
                  <Card key={h.label} variant="interactive">
                    <button
                      type="button"
                      onClick={h.onClick}
                      className="flex w-full flex-col items-center gap-2 p-4 leading-snug"
                    >
                      <span className="text-emerald-500">{h.icon}</span>
                      <span className="text-sm font-medium text-foreground">{h.label}</span>
                    </button>
                  </Card>
                ),
              )}
            </div>
          </Stack>
        </div>
      </Container>
    </ShopLayout>
  );
}
