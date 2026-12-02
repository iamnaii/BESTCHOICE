import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import * as Sentry from '@sentry/react';
import { staffDisplayName } from '@installment/shared';
import api, { setAccessToken, cancelPendingRefresh } from '@/lib/api';
import { setRequestCompany } from '@/lib/company-scope';
import { currentLocation, isPublicPage } from '@/lib/public-routes';

interface User {
  id: string;
  email: string;
  /** ชื่อจริงตามทะเบียน (ค่าดิบ) — ใช้หาอักษรย่อ/ค่าที่บันทึก · บนจอใช้ `displayName` */
  name: string;
  /** ชื่อเล่น — `/auth/me` และ `/auth/login` คืนมาตั้งแต่ 2 ธ.ค. 2569 */
  nickname?: string | null;
  /** ชื่อบนจอ "ชื่อ นามสกุล (ชื่อเล่น)" — `staffDisplayName` ตัวเดียว (คำตัดสินเจ้าของ 2 ธ.ค. 2569) */
  displayName: string;
  role: string;
  branchId: string | null;
  branchName?: string | null;
  preferences?: Record<string, unknown> | null;
  /** T15: default cash/bank account code (e.g. '11-1101') for payment deposit dimension. */
  defaultCashAccountCode?: string | null;
  yeastarExtension?: string | null;
  /** SP7.3 — dual entity: list of company codes this user can access */
  accessibleCompanies?: string[];
  /** SP7.3 — dual entity: the user's primary company scope */
  primaryCompany?: 'SHOP' | 'FINANCE' | null;
  /**
   * InternalControlActionBar — per-user override for the CUSTOM
   * reverse-permission mode. Null = follow role-based default.
   * Only consulted when `useUiFlags().reversePermission === 'CUSTOM'`.
   */
  canReverseOverride?: boolean | null;
}

/**
 * Tag Sentry events with the logged-in user so we know WHO hit an error.
 * We only pass id + role + branchId — no PII (email/name) per our
 * Sentry `beforeSend` redaction policy.
 */
function setSentryUser(user: User | null) {
  if (user) {
    Sentry.setUser({
      id: user.id,
      role: user.role,
      branchId: user.branchId ?? undefined,
    } as Sentry.User);
  } else {
    Sentry.setUser(null);
  }
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionError?: string | null;
  /** Submit email+password — sets token + user on AUTHENTICATED. */
  login: (email: string, password: string) => Promise<{ state: string; role?: string }>;
  logout: () => void;
  /** Re-fetch /auth/me — used by hooks that mutate user-scoped data (e.g. preferences). */
  refresh: () => Promise<User | null>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const authGeneration = useRef(0);

  const logout = useCallback(async () => {
    authGeneration.current++;
    cancelPendingRefresh();
    setSessionError(null);
    try {
      await api.post('/auth/logout', {});
    } catch {
      // ignore logout errors
    }
    setAccessToken(null);
    setRequestCompany(undefined);
    setUser(null);
    setIsLoading(false);
    setSentryUser(null);
    try {
      // โซนที่ค้างไว้เป็นของ session ก่อน — ถ้าไม่ล้าง คนถัดไปที่ล็อกอินบนเครื่องนี้
      // จะเปิดมาอยู่โหมดตั้งค่าของคนอื่น (และ role ที่ไม่มีเฟืองจะเจอเมนูว่างหนึ่งเฟรม)
      localStorage.removeItem('bc.sidebar.lastZone');
      localStorage.removeItem('bc.sidebar.workZone');
    } catch {
      /* ignore */
    }
  }, []);

  const fetchMe = useCallback(async (): Promise<User | null> => {
    const generation = authGeneration.current;
    try {
      // Always try /auth/me — even without an in-memory token.
      // On page refresh the token is lost (in-memory), but the refresh
      // token cookie is still there. The 401 interceptor in api.ts will
      // auto-call /auth/refresh to get a new access token.
      const { data } = await api.get('/auth/me', { timeout: 10000 });
      if (generation !== authGeneration.current) return null;
      setSessionError(null);
      const nextUser: User = {
        id: data.id,
        email: data.email,
        name: data.name,
        nickname: data.nickname ?? null,
        displayName: staffDisplayName({ name: data.name, nickname: data.nickname }),
        role: data.role,
        branchId: data.branchId,
        branchName: data.branch?.name || null,
        preferences: data.preferences ?? null,
        accessibleCompanies: data.accessibleCompanies ?? [],
        primaryCompany: data.primaryCompany ?? null,
        canReverseOverride: data.canReverseOverride ?? null,
        defaultCashAccountCode: data.defaultCashAccountCode ?? null,
        yeastarExtension: data.yeastarExtension ?? null,
      };
      setUser(nextUser);
      setSentryUser(nextUser);
      return nextUser;
    } catch (error: unknown) {
      if (generation !== authGeneration.current) return null;
      const axiosError = error as { response?: { status?: number }; code?: string };
      // Only logout on explicit 401 (unauthorized) - token refresh is handled by api.ts interceptor
      // Do NOT logout on network errors or timeouts as the token may still be valid
      if (axiosError.response?.status === 401) {
        void logout();
      } else {
        setSessionError(axiosError.response?.status === 429
          ? 'คำขอถี่เกินไป กรุณารอสักครู่แล้วลองเชื่อมต่อใหม่'
          : 'ยังเชื่อมต่อระบบไม่ได้ กรุณาลองเชื่อมต่อใหม่');
      }
      return null;
    } finally {
      if (generation === authGeneration.current) setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    // ข้าม /auth/me บนหน้าสาธารณะ — ไม่มี session ให้ถามอยู่แล้ว และ 401 ที่ตอบกลับมา
    // จะทำให้ interceptor เด้งออกจากหน้าไป /login (รายการอยู่ที่ lib/public-routes.ts ที่เดียว)
    if (isPublicPage(currentLocation())) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    fetchMe().finally(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Submit email+password — sets token + user on AUTHENTICATED.
   */
  const login = useCallback(
    async (email: string, password: string): Promise<{ state: string; role?: string }> => {
      authGeneration.current++;
      cancelPendingRefresh();
      setSessionError(null);
      const doLogin = () => api.post('/auth/login', { email, password }, { timeout: 30000 });
      let res;
      try {
        res = await doLogin();
      } catch (err: unknown) {
        const axErr = err as { code?: string };
        // Auto-retry once on timeout or network error (server cold start)
        if (
          axErr.code === 'ECONNABORTED' ||
          axErr.code === 'ECONNREFUSED' ||
          axErr.code === 'ERR_NETWORK'
        ) {
          res = await doLogin();
        } else {
          throw err;
        }
      }
      const { data } = res;

      if (data.state === 'AUTHENTICATED') {
        setAccessToken(data.accessToken);
        // refresh token is stored in httpOnly cookie by the server
        const nextUser: User = {
          id: data.user.id,
          email: data.user.email,
          name: data.user.name,
          nickname: data.user.nickname ?? null,
          displayName: staffDisplayName({ name: data.user.name, nickname: data.user.nickname }),
          role: data.user.role,
          branchId: data.user.branchId,
          branchName: data.user.branchName ?? data.user.branch?.name ?? null,
          accessibleCompanies: data.user.accessibleCompanies ?? [],
          primaryCompany: data.user.primaryCompany ?? null,
          canReverseOverride: data.user.canReverseOverride ?? null,
          defaultCashAccountCode: data.user.defaultCashAccountCode ?? null,
          yeastarExtension: data.user.yeastarExtension ?? null,
        };
        setUser(nextUser);
        setSentryUser(nextUser);
      }

      return { state: data.state, role: data.user?.role };
    },
    [],
  );

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: !!user,
      sessionError,
      login,
      logout,
      refresh: fetchMe,
    }),
    [user, isLoading, sessionError, login, logout, fetchMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
