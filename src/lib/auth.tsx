import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { rpc, toApiError, type ApiError } from './api';
import type { Role, StaffContext, StaffEvent } from './types';
import { hasRole } from './status';

interface AuthState {
  session: Session | null;
  ctx: StaffContext | null;
  loading: boolean;
  error: ApiError | null;
  eventId: string | null;
  event: StaffEvent | null;
  setEventId: (id: string) => void;
  reload: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  can: (...roles: Role[]) => boolean;
}
const Ctx = createContext<AuthState | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider ausente');
  return c;
};

const EVENT_KEY = 'smartfood-staff-event';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ctx, setCtx] = useState<StaffContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [eventId, setEventIdState] = useState<string | null>(() => localStorage.getItem(EVENT_KEY));

  const loadCtx = useCallback(async () => {
    try {
      const c = await rpc<StaffContext>('staff_context', {}, { retries: 2 });
      setCtx(c); setError(null);
      const events = c.events ?? [];
      setEventIdState((cur) => {
        if (cur && events.some((e) => e.id === cur)) return cur;
        const pick = events.find((e) => e.id === c.settings?.active_event_id) ?? events.find((e) => e.status === 'aberto') ?? events[0];
        return pick?.id ?? null;
      });
    } catch (e) {
      setError(toApiError(e));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) await loadCtx();
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setSession(s);
      if (evt === 'SIGNED_OUT') setCtx(null);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [loadCtx]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      if (/invalid login credentials/i.test(err.message)) throw new Error('E-mail ou senha incorretos.');
      if (/email not confirmed/i.test(err.message)) throw new Error('E-mail ainda não confirmado. Peça ao administrador para confirmar o usuário.');
      throw toApiError(err);
    }
    setSession(data.session);
    setLoading(true);
    await loadCtx();
    setLoading(false);
  }, [loadCtx]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    setCtx(null); setSession(null);
  }, []);

  const setEventId = useCallback((id: string) => { localStorage.setItem(EVENT_KEY, id); setEventIdState(id); }, []);
  const event = ctx?.events?.find((e) => e.id === eventId) ?? null;
  const can = useCallback((...roles: Role[]) => hasRole(ctx?.roles, ...roles), [ctx]);

  return (
    <Ctx.Provider value={{ session, ctx, loading, error, eventId, event, setEventId, reload: loadCtx, signIn, signOut, can }}>
      {children}
    </Ctx.Provider>
  );
}
