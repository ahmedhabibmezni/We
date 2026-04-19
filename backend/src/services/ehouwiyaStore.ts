import crypto from 'crypto';

export interface MockCitizen {
  digital_id: string;
  pin: string;
  full_name: string;
  cin: string;
  phone: string;
  operator: 'Tunisie Télécom' | 'Ooredoo' | 'Orange';
}

// Pre-configured demo citizens used by the mock e-Houwiya portal.
export const MOCK_CITIZENS: MockCitizen[] = [
  {
    digital_id: 'EH-123456',
    pin: '1234',
    full_name: 'Fatma Ben Ali',
    cin: '12345678',
    phone: '+21698765432',
    operator: 'Tunisie Télécom',
  },
  {
    digital_id: 'EH-789012',
    pin: '5678',
    full_name: 'Mohamed Trabelsi',
    cin: '87654321',
    phone: '+21622345678',
    operator: 'Ooredoo',
  },
  {
    digital_id: 'EH-DEMO01',
    pin: '0000',
    full_name: 'Demo User Hackathon',
    cin: '00000001',
    phone: '+21611111111',
    operator: 'Orange',
  },
];

export type SessionStatus = 'pending' | 'authorized' | 'denied' | 'consumed';

export interface OAuthSession {
  state: string;
  user_id: string; // backend user id (the Tontine user starting the verification)
  redirect_uri: string;
  app_name: string;
  scopes: string[];
  status: SessionStatus;
  code?: string;
  citizen?: MockCitizen;
  created_at: number;
}

const SESSION_TTL_MS = 15 * 60 * 1000;
const sessions = new Map<string, OAuthSession>();
const codeIndex = new Map<string, string>(); // code -> state

function purgeExpired(): void {
  const now = Date.now();
  for (const [state, s] of sessions) {
    if (now - s.created_at > SESSION_TTL_MS) {
      sessions.delete(state);
      if (s.code) codeIndex.delete(s.code);
    }
  }
}

export function createSession(input: {
  user_id: string;
  redirect_uri: string;
  app_name: string;
  scopes: string[];
}): OAuthSession {
  purgeExpired();
  const state = crypto.randomBytes(24).toString('hex');
  const session: OAuthSession = {
    state,
    user_id: input.user_id,
    redirect_uri: input.redirect_uri,
    app_name: input.app_name,
    scopes: input.scopes,
    status: 'pending',
    created_at: Date.now(),
  };
  sessions.set(state, session);
  return session;
}

export function getSession(state: string): OAuthSession | null {
  purgeExpired();
  return sessions.get(state) ?? null;
}

export function authorizeSession(
  state: string,
  citizen: MockCitizen,
): { code: string; redirect_url: string } | null {
  const session = sessions.get(state);
  if (!session || session.status !== 'pending') return null;
  const code = `EH-CODE-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
  session.status = 'authorized';
  session.code = code;
  session.citizen = citizen;
  codeIndex.set(code, state);
  const redirect = new URL(session.redirect_uri);
  redirect.searchParams.set('code', code);
  redirect.searchParams.set('state', state);
  return { code, redirect_url: redirect.toString() };
}

export function denySession(state: string): { redirect_url: string } | null {
  const session = sessions.get(state);
  if (!session) return null;
  session.status = 'denied';
  const redirect = new URL(session.redirect_uri);
  redirect.searchParams.set('error', 'access_denied');
  redirect.searchParams.set('state', state);
  return { redirect_url: redirect.toString() };
}

export function consumeCode(code: string): OAuthSession | null {
  purgeExpired();
  const state = codeIndex.get(code);
  if (!state) return null;
  const session = sessions.get(state);
  if (!session || session.status !== 'authorized' || !session.citizen) return null;
  session.status = 'consumed';
  codeIndex.delete(code);
  return session;
}

export function findCitizen(digitalId: string, pin: string): MockCitizen | null {
  const id = digitalId.trim().toUpperCase();
  if (!/^EH-/.test(id)) return null;
  if (!/^\d{4}$/.test(pin)) return null;

  const exact = MOCK_CITIZENS.find((c) => c.digital_id === id && c.pin === pin);
  if (exact) return exact;

  // Permissive fallback: any EH-XXXXXX with any 4-digit PIN works (hackathon demo)
  return {
    digital_id: id,
    pin,
    full_name: 'Citoyen Tunisien',
    cin: '00000000',
    phone: '+21600000000',
    operator: 'Tunisie Télécom',
  };
}
