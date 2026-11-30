import { createContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setAccessToken, setUnauthorizedHandler } from '../lib/api';

export interface AuthCustomer {
  id: string;
  name: string;
  phone: string | null;
  lineId: string | null;
  loyaltyBalance: number;
}

interface AuthState {
  customer: AuthCustomer | null;
  token: string | null;
  setAuth: (customer: AuthCustomer, token: string) => void;
  logout: () => void;
  hydrating: boolean;
}

export const AuthContext = createContext<AuthState>({} as AuthState);

const TOKEN_KEY = 'shop_auth_token';
const CUSTOMER_KEY = 'shop_auth_customer';

/** query ที่เป็นข้อมูลของลูกค้าที่ล็อกอิน — ต้องล้างตอนออกจากระบบ ไม่ให้ลูกค้าคนถัดไปในเบราว์เซอร์เดียวกันเห็น */
const CUSTOMER_QUERY_KEYS = [['my-orders'], ['order'], ['addresses']] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [customer, setCustomer] = useState<AuthCustomer | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [hydrating, setHydrating] = useState(true);

  useEffect(() => {
    const t = sessionStorage.getItem(TOKEN_KEY);
    const c = sessionStorage.getItem(CUSTOMER_KEY);
    if (t && c) {
      setToken(t);
      setCustomer(JSON.parse(c));
      setAccessToken(t);
    }
    setHydrating(false);
  }, []);

  const setAuth = useCallback((c: AuthCustomer, t: string) => {
    sessionStorage.setItem(TOKEN_KEY, t);
    sessionStorage.setItem(CUSTOMER_KEY, JSON.stringify(c));
    setToken(t);
    setCustomer(c);
    setAccessToken(t);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(CUSTOMER_KEY);
    setToken(null);
    setCustomer(null);
    setAccessToken(null);
    for (const queryKey of CUSTOMER_QUERY_KEYS) queryClient.removeQueries({ queryKey });
  }, [queryClient]);

  // token ที่ส่งไปได้ 401 = ออกจากระบบ (หน้า /account, /account/addresses, /orders และ /orders/:orderNumber พาไปหน้าเข้าสู่ระบบเองเมื่อไม่มีลูกค้า)
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  return (
    <AuthContext.Provider value={{ customer, token, setAuth, logout, hydrating }}>
      {children}
    </AuthContext.Provider>
  );
}
