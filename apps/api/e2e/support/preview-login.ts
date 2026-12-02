import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export type PreviewActor = { id: string; role: string; branchId?: string | null; accessibleCompanies: string[] };
export const previewActors: Record<string, PreviewActor> = {};
const requestActor = new AsyncLocalStorage<PreviewActor>();
export function currentActor() {
  return requestActor.getStore() ?? previewActors.owner;
}

// Local disposable preview only. These accounts match the development login buttons.
const accounts = [
  { email: 'admin@bestchoice.com', password: 'admin1234', key: 'owner' },
  { email: 'manager1@bestchoice.com', password: 'password123', key: 'branchManager' },
  { email: 'sales1@bestchoice.com', password: 'password123', key: 'sales' },
  { email: 'accountant@bestchoice.com', password: 'password123', key: 'accountant' },
  { email: 'finance@bestchoice.com', password: 'admin1234', key: 'financeManager' },
];

export function previewLogin(realOcr: boolean): RequestHandler {
  const cookieName = 'bc_preview_session_' + (process.env.CREDIT_PREVIEW_PORT || '5187');
  const cookieOptions = { path: '/api', httpOnly: true, sameSite: 'lax' as const };
  const sessions = new Map<string, PreviewActor>();
  const profile = (actor: PreviewActor) => ({
    ...actor,
    name: realOcr ? 'LOCAL · AI จริง' : 'LOCAL PREVIEW · AI จำลอง',
    email: accounts.find(account => previewActors[account.key]?.id === actor.id)?.email ?? 'preview@test.invalid',
    primaryCompany: 'SHOP',
  });

  return (req, res, next) => {
    const cookie = req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(cookieName + '='));
    const session = cookie?.slice(cookieName.length + 1);
    const actor = session === undefined ? previewActors.owner : sessions.get(session);
    const signIn = (user: PreviewActor) => {
      if (session) sessions.delete(session);
      const token = randomUUID();
      sessions.set(token, user);
      res.cookie(cookieName, token, cookieOptions);
      return token;
    };

    if (req.method === 'POST' && req.path === '/api/auth/login') {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const account = accounts.find(row => row.email === email && row.password === req.body?.password);
      if (!account) { res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }); return; }
      const user = previewActors[account.key];
      res.json({ state: 'AUTHENTICATED', accessToken: signIn(user), user: profile(user) });
      return;
    }
    if (req.method === 'POST' && req.path === '/api/auth/logout') {
      if (session) sessions.delete(session);
      res.cookie(cookieName, 'logged-out', cookieOptions).sendStatus(204);
      return;
    }
    if (req.method === 'POST' && req.path.startsWith('/api/preview/actor/')) {
      const key = req.path.slice('/api/preview/actor/'.length);
      if (!Object.prototype.hasOwnProperty.call(previewActors, key)) { res.status(400).json({ message: 'Unknown synthetic actor' }); return; }
      signIn(previewActors[key]);
      res.status(201).json({ id: previewActors[key].id, synthetic: true });
      return;
    }
    if (!actor) { res.sendStatus(401); return; }
    if (req.method === 'GET' && req.path === '/api/auth/me') { res.json(profile(actor)); return; }
    if (req.method === 'POST' && req.path === '/api/auth/refresh') { res.json({ accessToken: session ?? signIn(actor) }); return; }
    requestActor.run(actor, next);
  };
}
