import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import { MessageCircle, Smartphone } from '@/lib/icons';
import ShopLayout from '@/components/layout/ShopLayout';
import { Button, Card, CardBody, CategoryHero, Container, LoadingState, Stack } from '@/components';
import { api } from '@/lib/api';
import { copy, shopInfo } from '@/lib/copy';
import { useAuth } from '@/hooks/useAuth';
import { usePageMeta } from '@/hooks/usePageMeta';

interface PublicAuthConfig {
  lineLoginEnabled: boolean;
  lineLoginChannelId: string | null;
  lineLoginRedirectUri: string | null;
}

export const LINE_LOGIN_STATE_KEY = 'shop_line_login_state';
export const LINE_LOGIN_RETURN_TO_KEY = 'shop_line_login_return_to';

/**
 * Only same-site paths — never absolute URLs — so returnTo can't open-redirect.
 * Backslashes are rejected too: browsers normalize '/\evil.com' into a
 * protocol-relative URL, and the history API throws on it.
 */
export function sanitizeReturnTo(raw: string | null): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  return '/account';
}

export default function LoginPage() {
  // หัวแท็บ "เข้าสู่ระบบ | Bestchoice ลพบุรี" (ส่วน B8) — เดิมค้างเป็นชื่อหน้าแรก
  usePageMeta(copy.login.pageTitle, copy.login.intro);
  const { customer, hydrating } = useAuth();
  const [searchParams] = useSearchParams();
  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'));

  const { data: config, isLoading } = useQuery<PublicAuthConfig>({
    queryKey: ['shop', 'public-config', 'auth'],
    queryFn: () => api.get('/api/shop/public-config/auth').then((r) => r.data),
    staleTime: 5 * 60_000,
  });

  if (!hydrating && customer) {
    return <Navigate to={returnTo} replace />;
  }

  function startLineLogin() {
    if (!config?.lineLoginEnabled || !config.lineLoginChannelId || !config.lineLoginRedirectUri) {
      return;
    }
    const state = crypto.randomUUID();
    sessionStorage.setItem(LINE_LOGIN_STATE_KEY, state);
    sessionStorage.setItem(LINE_LOGIN_RETURN_TO_KEY, returnTo);
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: config.lineLoginChannelId,
      redirect_uri: config.lineLoginRedirectUri,
      state,
      scope: 'profile openid',
    });
    window.location.assign(`https://access.line.me/oauth2/v2.1/authorize?${params}`);
  }

  return (
    <ShopLayout>
      <CategoryHero
        title={copy.login.pageTitle}
        description={copy.login.intro}
        breadcrumbs={[{ label: 'หน้าแรก', to: '/' }, { label: copy.login.pageTitle }]}
      />
      <Container>
        <div className="py-10 md:py-14 max-w-md mx-auto">
          {isLoading || hydrating ? (
            <LoadingState variant="list" rows={3} />
          ) : config?.lineLoginEnabled ? (
            <Card>
              <CardBody>
                {/* คำอธิบายอยู่ใต้หัวข้อของหน้าแล้ว ไม่พิมพ์ซ้ำในการ์ด (ส่วน B8) */}
                <Stack gap={4}>
                  <Button variant="line" size="lg" fullWidth onClick={startLineLogin}>
                    <MessageCircle className="size-5" aria-hidden="true" />
                    {copy.login.lineCta}
                  </Button>
                </Stack>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardBody>
                <Stack gap={4}>
                  <div className="leading-snug">
                    <h2 className="text-lg font-semibold">{copy.login.disabledTitle}</h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {copy.login.disabledDescription}
                    </p>
                  </div>
                  <Button asChild variant="line" size="lg" fullWidth>
                    <a href={shopInfo.lineUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="size-5" aria-hidden="true" />
                      ทักไลน์ {shopInfo.lineHandle}
                    </a>
                  </Button>
                </Stack>
              </CardBody>
            </Card>
          )}
          {!(isLoading || hydrating) && (
            <div className="mt-6 space-y-3 leading-snug">
              <div
                className="flex items-center gap-3 text-xs text-muted-foreground"
                aria-hidden="true"
              >
                <span className="h-px flex-1 bg-border" />
                {copy.login.or}
                <span className="h-px flex-1 bg-border" />
              </div>
              <Button asChild variant="outline" size="lg" fullWidth>
                <Link to="/contract" reloadDocument>
                  <Smartphone className="size-5" aria-hidden="true" />
                  {copy.login.phoneCta}
                </Link>
              </Button>
              <p className="text-center text-xs text-muted-foreground">{copy.login.phoneNote}</p>
            </div>
          )}
        </div>
      </Container>
    </ShopLayout>
  );
}
