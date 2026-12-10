import { Bell, BellOff, Check, ChefHat, Clock } from 'lucide-react';
import { useNow } from '../../lib/hooks';
import { elapsed, orderNo, timeOnly } from '../../lib/format';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { ConnectionPill } from '../../components/common';
import { useOrderActions } from './orderUi';
import { useStaffOrders } from './useStaffOrders';

/** Tela simples para quem prepara: só pedidos pagos (ou liberados pelo admin). */
export default function PrepPage() {
  const { data, error, loading, refresh, realtime, lastUpdate, sound, toggleSound } = useStaffOrders(['confirmado']);
  const actions = useOrderActions(refresh);
  const now = useNow(5000);
  if (loading && !data) return <Spinner />;
  const queue = (data ?? []).filter((o) => o.status === 'confirmado' || (o.status === 'aguardando_pagamento' && o.unpaid_prep_authorized))
    .sort((a, b) => (a.paid_at ?? a.created_at).localeCompare(b.paid_at ?? b.created_at));
  const doing = (data ?? []).filter((o) => o.status === 'em_preparacao').sort((a, b) => (a.preparing_at ?? '').localeCompare(b.preparing_at ?? ''));

  const Card = ({ o, stage }: { o: (typeof queue)[number]; stage: 'fila' | 'preparo' }) => {
    const wait = now - new Date(o.paid_at ?? o.created_at).getTime();
    return (
      <article className={`card p-4 ${wait > 10 * 60_000 ? 'ring-2 ring-red-400' : ''}`} data-testid="prep-card" data-order={o.order_number}>
        <div className="flex items-center justify-between">
          <p className="text-4xl font-black tabular-nums text-dark">{orderNo(o.order_number)}</p>
          <p className="text-right text-sm text-gray-500"><Clock className="mr-1 inline h-4 w-4" />{elapsed(o.paid_at ?? o.created_at, now)}<br />recebido {timeOnly(o.created_at)}</p>
        </div>
        <ul className="mt-3 space-y-1 text-lg">
          {o.items.map((i) => <li key={i.name}><span className="inline-block min-w-10 rounded-lg bg-dark px-2 text-center font-black text-white">{i.quantity}</span> {i.name}</li>)}
        </ul>
        {o.notes && <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 font-semibold text-amber-950">⚠ {o.notes}</p>}
        <div className="mt-4 grid grid-cols-1 gap-2">
          {stage === 'fila' && <Button size="lg" variant="dark" loading={actions.busy === o.id} onClick={() => actions.advance(o, 'em_preparacao')}><ChefHat className="h-5 w-5" /> Iniciar preparação</Button>}
          <Button size="lg" loading={actions.busy === o.id} onClick={() => actions.advance(o, 'pronto')}><Check className="h-5 w-5" /> Pedido pronto</Button>
        </div>
      </article>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Preparação</h1>
        <Button variant="secondary" size="sm" onClick={toggleSound} aria-pressed={sound}>{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Som de novo pedido</Button>
        <ConnectionPill realtime={realtime} error={error} lastUpdate={lastUpdate} />
      </div>
      {error && <div className="mb-3"><ErrorBox error={error} onRetry={refresh} /></div>}
      <div className="grid gap-5 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-lg font-bold text-sky-800">Na fila ({queue.length})</h2>
          <div className="space-y-3">{queue.map((o) => <Card key={o.id} o={o} stage="fila" />)}{queue.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-gray-500">Nenhum pedido esperando. 🎉</p>}</div>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-bold text-violet-800">Preparando ({doing.length})</h2>
          <div className="space-y-3">{doing.map((o) => <Card key={o.id} o={o} stage="preparo" />)}{doing.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-gray-500">Nada em preparo agora.</p>}</div>
        </section>
      </div>
      <p className="mt-4 text-sm text-gray-500">Pedidos só aparecem aqui depois que o pagamento é confirmado pela equipe financeira.</p>
    </div>
  );
}
