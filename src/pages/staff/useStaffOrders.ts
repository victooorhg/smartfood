import { useEffect, useRef, useState } from 'react';
import { rpc } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { beep } from '../../lib/sound';
import type { StaffOrder } from '../../lib/types';

/** Pedidos do evento selecionado, com tempo real + consulta periódica e aviso sonoro de novos pedidos. */
export function useStaffOrders(watchStatuses: string[] = ['aguardando_pagamento', 'confirmado']) {
  const { eventId } = useAuth();
  const live = useLiveData<StaffOrder[]>(() => rpc<StaffOrder[]>('staff_list_orders', { p_event_id: eventId }, { retries: 1 }), [eventId], {
    pollMs: 4000, realtimeTables: ['orders'], realtimeFilter: eventId ? `event_id=eq.${eventId}` : undefined, enabled: !!eventId,
  });
  const [sound, setSound] = useState(() => localStorage.getItem('smartfood-staff-sound') === '1');
  const seen = useRef<Set<string> | null>(null);
  const watchKey = watchStatuses.join(',');
  useEffect(() => {
    if (!live.data) return;
    const relevant = live.data.filter((o) => watchKey.split(',').includes(o.status)).map((o) => o.id);
    if (seen.current) {
      const fresh = relevant.filter((id) => !seen.current!.has(id));
      if (fresh.length && sound) beep('new');
    }
    seen.current = new Set([...(seen.current ?? []), ...relevant]);
  }, [live.data, sound, watchKey]);
  const toggleSound = () => { const v = !sound; setSound(v); localStorage.setItem('smartfood-staff-sound', v ? '1' : '0'); if (v) beep('new'); };
  return { ...live, sound, toggleSound };
}
