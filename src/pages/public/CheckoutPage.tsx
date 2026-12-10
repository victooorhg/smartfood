import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, QrCode, ShieldCheck, WifiOff } from 'lucide-react';
import { rpc, toApiError, type ApiError } from '../../lib/api';
import { useOnline } from '../../lib/hooks';
import { useCart } from '../../lib/useCart';
import { brl, parseBRL } from '../../lib/format';
import { getPending, saveOrder, setPending } from '../../lib/orderHistory';
import type { MenuData, OrderReceipt, PaymentMethod } from '../../lib/types';
import { Button, ErrorBox, Field, Spinner, useToast } from '../../components/ui';
import { DemoRibbon, useEventTheme } from '../../components/common';
import { CartList } from './MenuPage';

function newKey(): string {
  return crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export default function CheckoutPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const online = useOnline();
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const cart = useCart(menu?.event?.id, menu?.settings.max_items_per_order);
  const [name, setName] = useState(() => localStorage.getItem('smartfood-name') ?? '');
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [needChange, setNeedChange] = useState(false);
  const [changeFor, setChangeFor] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [uncertain, setUncertain] = useState(false);
  useEventTheme(menu?.event?.colors);

  const load = async () => {
    try {
      setLoadError(null);
      setMenu(await rpc<MenuData>('get_public_menu', { p_slug: slug }, { retries: 2 }));
    } catch (e) { setLoadError(toApiError(e)); }
  };
  useEffect(() => { void load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // revalida o carrinho assim que o cardápio chega
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    if (!menu?.event || synced) return;
    if (cart.items.length === 0 && localStorage.getItem(`smartfood-cart-${menu.event.id}`) === null) { setSynced(true); return; }
    if (cart.items.length === 0) return; // aguardando carregar do armazenamento
    cart.sync(menu.products).forEach((c) => toast(c, 'info'));
    setSynced(true);
  }, [menu, cart.items.length, synced]); // eslint-disable-line react-hooks/exhaustive-deps

  const ev = menu?.event;
  const pixOk = !!(ev?.allow_pix && menu?.settings.pix_enabled);
  const cashOk = !!(ev?.allow_cash && menu?.settings.cash_enabled);
  useEffect(() => { if (!method && menu) setMethod(pixOk ? 'pix' : cashOk ? 'dinheiro' : null); }, [menu, pixOk, cashOk, method]);

  const total = cart.totals.total;
  const changeCents = parseBRL(changeFor);
  const changeInvalid = method === 'dinheiro' && needChange && (changeCents === null || changeCents < total);
  const signature = useMemo(() => JSON.stringify({ e: ev?.id, i: cart.items.map((i) => [i.id, i.qty]), m: method, n: name.trim(), c: needChange ? changeCents : null, o: notes.trim() }),
    [ev?.id, cart.items, method, name, needChange, changeCents, notes]);

  const submit = async () => {
    if (!ev || !method || cart.items.length === 0 || changeInvalid) return;
    setSending(true); setError(null);
    // mesma chave enquanto o pedido for o mesmo => reenvio não duplica
    let pending = getPending();
    if (!pending || pending.signature !== signature || pending.eventId !== ev.id) {
      pending = { eventId: ev.id, key: newKey(), signature, createdAt: Date.now() };
      setPending(pending);
    }
    try {
      const r = await rpc<OrderReceipt>('create_order', {
        p_event_id: ev.id,
        p_items: cart.items.map((i) => ({ event_product_id: i.id, quantity: i.qty })),
        p_customer_name: name.trim(),
        p_payment_method: method,
        p_notes: notes.trim(),
        p_change_for_cents: method === 'dinheiro' && needChange ? changeCents : null,
        p_idempotency_key: pending.key,
      }, { retries: 3 });
      saveOrder({ code: r.tracking_code, number: r.order_number, eventName: ev.name, eventSlug: ev.slug, total: r.total_cents, createdAt: r.created_at });
      if (name.trim()) localStorage.setItem('smartfood-name', name.trim());
      setPending(null);
      cart.clear();
      navigate(`/pedido/${r.tracking_code}?novo=1`, { replace: true });
    } catch (e) {
      const err = toApiError(e);
      setError(err);
      setUncertain(err.network);
      if (['ESTOQUE_INSUFICIENTE', 'PRODUTO_INDISPONIVEL', 'LIMITE_ITENS'].includes(err.code)) {
        setPending(null);
        try {
          const fresh = await rpc<MenuData>('get_public_menu', { p_slug: slug });
          setMenu(fresh);
          cart.sync(fresh.products).forEach((c) => toast(c, 'info'));
        } catch { /* mantém */ }
      }
      if (err.code === 'EVENTO_FECHADO') setPending(null);
    } finally {
      setSending(false);
    }
  };

  if (!menu && !loadError) return <Spinner label="Preparando seu pedido…" />;
  if (!menu || !ev) return <div className="mx-auto max-w-xl p-4"><ErrorBox error={loadError ?? 'Evento não encontrado.'} onRetry={load} /></div>;

  return (
    <div className="min-h-screen pb-10">
      {ev.is_demo && <DemoRibbon />}
      <header className="bg-dark text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Link to={`/e/${ev.slug}`} className="rounded-xl p-2 hover:bg-white/10" aria-label="Voltar ao cardápio"><ArrowLeft className="h-5 w-5" /></Link>
          <h1 className="text-lg font-bold">Finalizar pedido</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <section className="card p-4">
          <h2 className="mb-2 font-bold text-dark">Resumo</h2>
          <CartList cart={cart} products={menu.products} />
          <Link to={`/e/${ev.slug}`} className="mt-2 inline-block text-sm font-semibold text-primary underline">+ Adicionar mais itens</Link>
        </section>

        {cart.items.length > 0 && <>
          <section className="card space-y-4 p-4">
            <Field label="Seu nome ou apelido (opcional)" hint="Pode deixar em branco: você será chamado pela senha do pedido.">
              <input className="input" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} maxLength={40} autoComplete="nickname" placeholder="Ex.: Ana" />
            </Field>

            <fieldset>
              <legend className="label">Forma de pagamento</legend>
              <div className="grid grid-cols-2 gap-3">
                <PayOption active={method === 'pix'} disabled={!pixOk} onClick={() => setMethod('pix')} icon={<QrCode className="h-7 w-7" />} title="Pix" desc="QR Code ou copia e cola" />
                <PayOption active={method === 'dinheiro'} disabled={!cashOk} onClick={() => setMethod('dinheiro')} icon={<Banknote className="h-7 w-7" />} title="Dinheiro" desc="Pague no caixa" />
              </div>
              {!pixOk && !cashOk && <p className="mt-2 text-sm text-red-700">Nenhuma forma de pagamento disponível. Procure a equipe.</p>}
            </fieldset>

            {method === 'dinheiro' && (
              <div className="rounded-xl bg-gray-50 p-3">
                <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-[var(--c-primary)]" checked={needChange} onChange={(e) => setNeedChange(e.target.checked)} /> Vou precisar de troco</label>
                {needChange && (
                  <Field label="Troco para quanto?" className="mt-2" hint={changeInvalid ? <span className="text-red-600">Informe um valor maior ou igual a {brl(total)}.</span> : 'Ex.: 10,00'}>
                    <input className="input" inputMode="decimal" value={changeFor} onChange={(e) => setChangeFor(e.target.value)} placeholder="R$ 0,00" />
                  </Field>
                )}
              </div>
            )}

            <Field label="Observação (opcional)" hint="Ex.: sem cebola, sem gelo.">
              <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 200))} maxLength={200} />
            </Field>
          </section>

          {error && (
            <ErrorBox error={uncertain ? { message: 'A internet falhou durante o envio. Não sabemos se o pedido chegou. Toque em "Enviar pedido" de novo: o sistema NÃO vai duplicar.', network: true } : error}
              title={uncertain ? 'Conexão instável' : 'Não foi possível enviar'} />
          )}
          {!online && <p className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><WifiOff className="h-4 w-4" /> Sem internet. Conecte-se para enviar o pedido, ou faça o pedido no balcão.</p>}

          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between text-xl font-extrabold text-dark"><span>Total</span><span className="tabular-nums" data-testid="checkout-total">{brl(total)}</span></div>
            <Button size="lg" className="w-full" loading={sending} disabled={!method || changeInvalid || ev.status !== 'aberto' || !online} onClick={submit} data-testid="submit-order">
              {sending ? 'Enviando…' : uncertain ? 'Enviar pedido de novo' : 'Enviar pedido'}
            </Button>
            {ev.status !== 'aberto' && <p className="mt-2 text-center text-sm text-amber-800">Os pedidos estão pausados no momento.</p>}
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-500"><ShieldCheck className="h-4 w-4" /> Não pedimos CPF, telefone nem cadastro.</p>
          </div>
        </>}
      </main>
    </div>
  );
}

function PayOption({ active, disabled, onClick, icon, title, desc }: { active: boolean; disabled: boolean; onClick: () => void; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <button type="button" role="radio" aria-checked={active} disabled={disabled} onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-2xl p-4 text-center ring-2 transition disabled:opacity-40 ${active ? 'bg-primary/10 text-dark ring-primary' : 'bg-white ring-gray-200 hover:ring-gray-300'}`}>
      <span className={active ? 'text-primary' : 'text-gray-500'}>{icon}</span>
      <span className="font-bold">{title}</span>
      <span className="text-xs text-gray-500">{disabled ? 'Indisponível' : desc}</span>
    </button>
  );
}
