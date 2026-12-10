import { useMemo, useState } from 'react';
import { Bell, BellOff, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useNow } from '../../lib/hooks';
import { ALL_STATUSES, STATUS_BAR, STATUS_SHORT } from '../../lib/status';
import type { OrderStatus, StaffOrder } from '../../lib/types';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { ConnectionPill } from '../../components/common';
import { OrderCard, OrderDetailModal, PayModal, useOrderActions } from './orderUi';
import { useStaffOrders } from './useStaffOrders';

export default function OrdersPage() {
  const { ctx, event } = useAuth();
  const { data, error, loading, refresh, realtime, lastUpdate, sound, toggleSound } = useStaffOrders();
  const actions = useOrderActions(refresh);
  const now = useNow(15000);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<OrderStatus>('aguardando_pagamento');
  const [payFor, setPayFor] = useState<StaffOrder | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const g = Object.fromEntries(ALL_STATUSES.map((s) => [s, [] as StaffOrder[]])) as Record<OrderStatus, StaffOrder[]>;
    const term = q.trim().toLowerCase();
    for (const o of data ?? []) {
      if (term && !String(o.order_number).padStart(3, '0').includes(term) && !o.customer_name.toLowerCase().includes(term) && !(o.notes ?? '').toLowerCase().includes(term)) continue;
      g[o.status].push(o);
    }
    g.entregue.sort((a, b) => (b.delivered_at ?? '').localeCompare(a.delivered_at ?? ''));
    g.cancelado.sort((a, b) => (b.cancelled_at ?? '').localeCompare(a.cancelled_at ?? ''));
    return g;
  }, [data, q]);

  if (loading && !data) return <Spinner label="Carregando pedidos…" />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Pedidos</h1>
        <label className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input className="input w-48 py-2 pl-9" placeholder="Nº, nome ou obs." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pedido" /></label>
        <Button variant="secondary" size="sm" onClick={toggleSound} aria-pressed={sound}>{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Som</Button>
        <Button variant="secondary" size="sm" onClick={refresh}><RefreshCw className="h-4 w-4" /> Atualizar</Button>
        <ConnectionPill realtime={realtime} error={error} lastUpdate={lastUpdate} />
      </div>
      {error && <div className="mb-3"><ErrorBox error={error} onRetry={refresh} /></div>}

      {/* Celular: abas por status */}
      <div className="mb-3 flex gap-1 overflow-x-auto lg:hidden" role="tablist">
        {ALL_STATUSES.map((s) => (
          <button key={s} role="tab" aria-selected={tab === s} onClick={() => setTab(s)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${tab === s ? 'bg-dark text-white' : 'bg-white ring-1 ring-gray-200'}`}>
            {STATUS_SHORT[s]} ({grouped[s].length})
          </button>
        ))}
      </div>
      <div className="lg:hidden space-y-3">
        {grouped[tab].slice(0, tab === 'entregue' || tab === 'cancelado' ? 30 : 200).map((o) => <OrderCard key={o.id} o={o} now={now} actions={actions} onPay={setPayFor} onDetail={(x) => setDetail(x.id)} compact />)}
        {grouped[tab].length === 0 && <p className="py-8 text-center text-gray-500">Nenhum pedido aqui.</p>}
      </div>

      {/* Computador/tablet: Kanban */}
      <div className="hidden gap-3 overflow-x-auto pb-4 lg:flex" data-testid="kanban">
        {ALL_STATUSES.map((s) => (
          <section key={s} className="w-[270px] shrink-0 rounded-2xl bg-black/[.03] p-2 2xl:w-auto 2xl:flex-1" aria-label={STATUS_SHORT[s]}>
            <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-bold text-gray-700"><span className={`h-3 w-3 rounded-full ${STATUS_BAR[s]}`} />{STATUS_SHORT[s]} <span className="ml-auto rounded-full bg-white px-2 text-xs">{grouped[s].length}</span></h2>
            <div className="space-y-2">
              {grouped[s].slice(0, s === 'entregue' || s === 'cancelado' ? 20 : 200).map((o) => <OrderCard key={o.id} o={o} now={now} actions={actions} onPay={setPayFor} onDetail={(x) => setDetail(x.id)} compact />)}
            </div>
          </section>
        ))}
      </div>
      <PayModal order={payFor} onClose={() => setPayFor(null)} onConfirm={(r) => payFor && actions.confirmPayment(payFor, r)} />
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} businessName={ctx?.settings?.business_name} eventName={event?.name} />
    </div>
  );
}
