import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Bell, BellOff, Check, ChefHat, CircleDollarSign, Copy, PartyPopper, Receipt, ShoppingBag, XCircle } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import { brl, dateTime, orderNo, timeOnly } from '../../lib/format';
import { METHOD_LABEL, PAYMENT_LABEL, STATUS_LABEL } from '../../lib/status';
import { beep, unlockAudio } from '../../lib/sound';
import type { OrderStatus, OrderStatusData } from '../../lib/types';
import { Button, ErrorBox, Spinner, Stars, useToast } from '../../components/ui';
import { ConnectionPill, DemoRibbon, Logo, useEventTheme } from '../../components/common';
import PixPayment from '../../components/PixPayment';

const STEPS: { key: OrderStatus; label: string; icon: typeof Check }[] = [
  { key: 'aguardando_pagamento', label: 'Aguardando confirmação do pagamento', icon: CircleDollarSign },
  { key: 'confirmado', label: 'Pedido confirmado', icon: Receipt },
  { key: 'em_preparacao', label: 'Em preparação', icon: ChefHat },
  { key: 'pronto', label: 'Pronto para retirada', icon: PartyPopper },
  { key: 'entregue', label: 'Entregue', icon: ShoppingBag },
];

export default function OrderPage() {
  const { code = '' } = useParams();
  const [params] = useSearchParams();
  const isNew = params.get('novo') === '1';
  const [pollMs, setPollMs] = useState(4000);
  const { data, error, loading, refresh, lastUpdate } = useLiveData<OrderStatusData | null>(
    () => rpc<OrderStatusData | null>('get_order_status', { p_code: code }, { retries: 1 }), [code], { pollMs });
  useEventTheme(data?.event?.colors);
  const [sound, setSound] = useState(() => localStorage.getItem('smartfood-sound') === '1');
  const prevStatus = useRef<OrderStatus | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!data) return;
    const done = data.status === 'entregue' || data.status === 'cancelado';
    setPollMs(done ? 30000 : 4000);
    if (prevStatus.current && prevStatus.current !== data.status && data.status === 'pronto') {
      if (sound) beep('ready');
      toast('Seu pedido está pronto! Retire no balcão.', 'success');
    }
    prevStatus.current = data.status;
    document.title = data.status === 'pronto' ? `🔔 Pedido ${orderNo(data.order_number)} PRONTO` : `Pedido ${orderNo(data.order_number)} — SmartFood`;
  }, [data, sound, toast]);

  if (loading && data === null && !error) return <Spinner label="Buscando seu pedido…" />;
  if (error && !data) return <div className="mx-auto max-w-xl p-4"><ErrorBox error={error} onRetry={refresh} /></div>;
  if (!data) return (
    <div className="mx-auto max-w-md p-6 text-center">
      <XCircle className="mx-auto h-12 w-12 text-gray-400" />
      <h1 className="mt-3 text-2xl font-bold text-dark">Pedido não encontrado</h1>
      <p className="mt-2 text-gray-600">Confira o link. Por segurança, só é possível ver um pedido pelo link recebido ao fazê-lo.</p>
      <Link to="/meus-pedidos"><Button className="mt-4">Ver pedidos deste aparelho</Button></Link>
    </div>
  );

  const d = data;
  const cancelled = d.status === 'cancelado';
  const currentIdx = STEPS.findIndex((s) => s.key === d.status);
  const ready = d.status === 'pronto';
  const timeFor = (k: OrderStatus) => ({ aguardando_pagamento: d.created_at, confirmado: d.paid_at, em_preparacao: d.preparing_at, pronto: d.ready_at, entregue: d.delivered_at, cancelado: d.cancelled_at }[k]);

  const toggleSound = () => {
    const v = !sound; setSound(v); localStorage.setItem('smartfood-sound', v ? '1' : '0');
    if (v) { unlockAudio(); beep('new'); }
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href.replace(/\?.*$/, '')); toast('Link copiado!'); } catch { toast('Não foi possível copiar. Salve esta página nos favoritos.', 'info'); }
  };

  return (
    <div className="min-h-screen pb-10">
      {d.event?.is_demo && <DemoRibbon />}
      <header className="bg-dark text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Logo src={d.event?.logo_url ?? d.business.logo_url} className="h-10 w-10 bg-white/10" />
          <div className="flex-1"><p className="font-bold">{d.business.name}</p><p className="text-xs text-white/70">{d.event?.name}</p></div>
          <Link to={`/e/${d.event?.slug ?? ''}`} className="rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold">Cardápio</Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <section className={`card overflow-hidden text-center ${ready ? 'ring-4 ring-green-500' : ''}`} aria-live="polite">
          <div className={`px-4 py-6 ${ready ? 'bg-green-600 text-white' : cancelled ? 'bg-red-50' : 'bg-white'}`}>
            <p className={`text-sm font-bold uppercase tracking-widest ${ready ? 'text-white/90' : 'text-gray-500'}`}>Pedido nº</p>
            <p className={`text-7xl font-black tabular-nums tracking-tight ${ready ? '' : 'text-dark'}`} data-testid="order-number">{orderNo(d.order_number)}</p>
            {d.customer_name && <p className="mt-1 font-semibold">{d.customer_name}</p>}
            {ready ? (
              <p className="mt-3 text-2xl font-extrabold">Seu pedido está PRONTO! Retire no balcão.</p>
            ) : cancelled ? (
              <p className="mt-3 font-bold text-red-700">Pedido cancelado{d.cancel_reason ? `: ${d.cancel_reason}` : ''}</p>
            ) : isNew && d.status === 'aguardando_pagamento' ? (
              <>
                <p className="mt-3 text-xl font-extrabold text-primary">Seu pedido foi recebido!</p>
                <p className="mt-1 text-sm text-gray-600">Acompanhe o andamento por aqui e retire quando sua senha for chamada.</p>
              </>
            ) : (
              <p className="mt-3 text-lg font-bold text-dark" data-testid="order-status">{STATUS_LABEL[d.status]}</p>
            )}
            {d.orders_ahead !== null && d.orders_ahead > 0 && <p className="mt-1 text-sm text-gray-600">{d.orders_ahead} pedido(s) na sua frente</p>}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-gray-100 px-4 py-3">
            <Button size="sm" variant="secondary" onClick={toggleSound} aria-pressed={sound}>{sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}{sound ? 'Aviso sonoro ligado' : 'Ligar aviso sonoro'}</Button>
            <Button size="sm" variant="secondary" onClick={copyLink}><Copy className="h-4 w-4" /> Copiar link do pedido</Button>
            <ConnectionPill error={error} lastUpdate={lastUpdate} />
          </div>
        </section>

        {d.status === 'aguardando_pagamento' && d.payment_status === 'pendente' && (
          d.payment_method === 'pix' && d.pix ? <PixPayment pix={d.pix} amountCents={d.total_cents} orderNumber={d.order_number} /> : (
            <div className="rounded-2xl bg-amber-50 p-4 text-amber-950 ring-1 ring-amber-200">
              <p className="font-bold">Pague {brl(d.total_cents)} em dinheiro no caixa</p>
              <p className="text-sm">Informe o número do pedido: <strong>{orderNo(d.order_number)}</strong>.{d.change_for_cents ? ` Troco para ${brl(d.change_for_cents)}.` : ''}</p>
            </div>
          )
        )}
        {d.expires_at && d.status === 'aguardando_pagamento' && (
          <p className="rounded-xl bg-gray-100 p-3 text-center text-sm text-gray-700">Pague até <strong>{timeOnly(d.expires_at)}</strong>. Depois disso a reserva é cancelada automaticamente.</p>
        )}

        {!cancelled && (
          <section className="card p-4" aria-label="Andamento do pedido">
            <ol className="relative space-y-4">
              {STEPS.map((s, i) => {
                const done = i < currentIdx || (i === currentIdx && s.key === 'entregue');
                const current = i === currentIdx && s.key !== 'entregue';
                const t = timeFor(s.key);
                const Icon = s.icon;
                return (
                  <li key={s.key} className="flex items-center gap-3">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${done ? 'bg-primary text-white' : current ? 'bg-accent text-dark ring-4 ring-accent/30' : 'bg-gray-100 text-gray-400'}`}>
                      {done ? <Check className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                    </span>
                    <div className="flex-1">
                      <p className={`font-semibold ${done || current ? 'text-dark' : 'text-gray-400'}`}>{s.key === 'aguardando_pagamento' && d.payment_status === 'confirmado' ? 'Pagamento confirmado' : s.label}</p>
                      {t && (done || current) && <p className="text-xs text-gray-500">{timeOnly(t)}</p>}
                    </div>
                    {current && <span className="h-2.5 w-2.5 animate-ping rounded-full bg-accent" aria-hidden />}
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {d.status === 'entregue' && !d.reviewed && <ReviewForm code={code} onDone={refresh} />}
        {d.status === 'entregue' && d.reviewed && <p className="rounded-2xl bg-green-50 p-4 text-center font-semibold text-green-800">Obrigado pela avaliação! 💚</p>}

        <section className="card p-4">
          <h2 className="mb-2 font-bold text-dark">Itens</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {d.items.map((i) => <li key={i.name} className="flex justify-between py-2"><span>{i.quantity}× {i.name}</span><span className="tabular-nums">{brl(i.line_total_cents)}</span></li>)}
          </ul>
          {d.discount_cents > 0 && <p className="mt-2 flex justify-between text-sm text-green-700"><span>Descontos</span><span>− {brl(d.discount_cents)}</span></p>}
          <p className="mt-2 flex justify-between border-t border-gray-100 pt-2 text-lg font-extrabold"><span>Total</span><span className="tabular-nums">{brl(d.total_cents)}</span></p>
          <p className="mt-2 text-sm text-gray-600">{METHOD_LABEL[d.payment_method]} · {PAYMENT_LABEL[d.payment_status]} · feito em {dateTime(d.created_at)}</p>
          {d.notes && <p className="mt-1 text-sm text-gray-600">Obs.: {d.notes}</p>}
        </section>
        <p className="text-center text-xs text-gray-500">Este link é o seu comprovante. Não compartilhe com outras pessoas.</p>
      </main>
    </div>
  );
}

function ReviewForm({ code, onDone }: { code: string; onDone: () => void }) {
  const [v, setV] = useState({ quality: 0, service: 0, speed: 0, digital: 0, overall: 0 });
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const items: [keyof typeof v, string][] = [['quality', 'Qualidade do produto'], ['service', 'Atendimento'], ['speed', 'Rapidez'], ['digital', 'Experiência com o sistema digital'], ['overall', 'Satisfação geral']];
  const complete = Object.values(v).every((x) => x > 0);
  const send = async () => {
    setBusy(true); setErr(null);
    try {
      await rpc('submit_review', { p_code: code, p_quality: v.quality, p_service: v.service, p_speed: v.speed, p_digital: v.digital, p_overall: v.overall, p_comment: comment.trim() }, { retries: 2 });
      onDone();
    } catch (e) {
      const a = toApiError(e);
      if (a.code === 'JA_AVALIADO') onDone(); else setErr(a.message);
    } finally { setBusy(false); }
  };
  return (
    <section className="card p-4" data-testid="review-form">
      <h2 className="text-lg font-bold text-dark">Como foi sua experiência? (opcional)</h2>
      <div className="mt-3 space-y-3">
        {items.map(([k, label]) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-gray-700">{label}</span>
            <Stars value={v[k]} onChange={(n) => setV({ ...v, [k]: n })} label={label} />
          </div>
        ))}
        <textarea className="input" rows={2} maxLength={500} placeholder="Comentário (opcional)" value={comment} onChange={(e) => setComment(e.target.value)} />
        {err && <p className="text-sm text-red-700">{err}</p>}
        <Button className="w-full" disabled={!complete} loading={busy} onClick={send} data-testid="send-review">Enviar avaliação</Button>
      </div>
    </section>
  );
}
