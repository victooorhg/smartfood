import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { toApiError, type ApiError } from './api';

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

interface LiveOptions {
  /** intervalo de consulta quando NÃO há tempo real */
  pollMs?: number;
  /** tabelas para ouvir pela Realtime (apenas equipe logada) */
  realtimeTables?: string[];
  realtimeFilter?: string;
  enabled?: boolean;
}

/**
 * Carrega dados e mantém atualizados: Realtime (quando disponível) + consulta periódica (plano B).
 * Em erro, mantém os últimos dados e mostra o aviso; tenta de novo sozinho.
 */
export function useLiveData<T>(loader: () => Promise<T>, deps: unknown[], opts: LiveOptions = {}) {
  const { pollMs = 5000, realtimeTables, realtimeFilter, enabled = true } = opts;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [realtime, setRealtime] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const inflight = useRef(false);

  const refresh = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const d = await loaderRef.current();
      setData(d); setError(null); setLastUpdate(Date.now());
    } catch (e) {
      setError(toApiError(e));
    } finally {
      inflight.current = false; setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, refresh, ...deps]);

  // consulta periódica (mais lenta se a Realtime estiver ativa)
  useEffect(() => {
    if (!enabled) return;
    const ms = realtime ? Math.max(pollMs * 4, 20000) : pollMs;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, ms);
    const onVis = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis); };
  }, [enabled, pollMs, realtime, refresh]);

  // Realtime (aviso de mudança -> recarrega pelos RPCs)
  const tablesKey = realtimeTables?.join(',') ?? '';
  useEffect(() => {
    if (!enabled || !tablesKey) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const debounced = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void refresh(), 250); };
    const channel = supabase.channel(`live-${tablesKey}-${realtimeFilter ?? 'all'}-${Math.random().toString(36).slice(2)}`);
    for (const table of tablesKey.split(',')) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, ...(realtimeFilter ? { filter: realtimeFilter } : {}) }, debounced);
    }
    channel.subscribe((status) => setRealtime(status === 'SUBSCRIBED'));
    return () => { if (timer) clearTimeout(timer); setRealtime(false); void supabase.removeChannel(channel); };
  }, [enabled, tablesKey, realtimeFilter, refresh]);

  return { data, error, loading, refresh, realtime, lastUpdate, setData };
}

export function useAsync() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    try { return await fn(); } finally { setBusy(false); }
  }, []);
  return { busy, run };
}
