import { useMemo, useState } from 'react';
import { Banknote, Minus, Plus, Printer, QrCode, RotateCcw, Trash2 } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { addProduct, setQty, totals, type CartItem, maxFor } from '../../lib/cart';
import { brl, orderNo, parseBRL } from '../../lib/format';
import type { MenuData, OrderReceipt, PaymentMethod } from '../../lib/types';
import { Button, ErrorBox, Field, Spinner, Toggle, useToast } from '../../components/ui';
import { ProductImage } from '../../components/common';
import { OrderDetailModal } from './orderUi';

const uuid = () => crypto.randomUUID();

/** Venda presencial: para clientes sem celular. Mesmas regras de estoque e preço do pedido online. */
export default function CounterPage() {
  const { event, ctx, can } = useAuth();
  const toast = useToast();
  const { data, error, loading, refresh } = useLiveData<MenuData>(() => rpc<MenuData>('get_public_menu', { p_slug: event?.slug }), [event?.slug], { pollMs: 10000, enabled: !!event });
  const [items, setItems] = useState<CartItem[]>([]);
  const [method, setMethod] = useState<PaymentMethod>('dinheiro');
  const [paid, setPaid] = useState(true);
  const [received, setReceived] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(uuid);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<OrderReceipt | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const t = totals(items);
  const r = parseBRL(received);
  const change = method === 'dinheiro' && r !== null ? r - t.total : null;
  const bad = paid && method === 'dinheiro' && received.trim() !== '' && (r === null || r < t.total);
  const products = useMemo(() => data?.products ?? [], [data]);
  const canTakePayment = can('atendimento', 'financeiro');

  const reset = () => { setItems([]); setReceived(''); setName(''); setNotes(''); setKey(uuid()); setDone(null); };
  const submit = async () => {
    if (!event || items.length === 0) return;
    setBusy(true);
    try {
      const res = await rpc<OrderReceipt>('staff_create_counter_order', {
        p_event_id: event.id, p_items: items.map((i) => ({ event_product_id: i.id, quantity: i.qty })), p_customer_name: name.trim(),
        p_payment_method: method, p_notes: notes.trim(), p_mark_paid: paid && canTakePayment, p_received_cents: method === 'dinheiro' && r !== null ? r : null, p_idempotency_key: key,
      }, { retries: 3 });
      setDone(res); toast(`Pedido ${orderNo(res.order_number)} criado`); void refresh();
    } catch (e) {
      const a = toApiError(e);
      toast(a.message, 'error');
      if (!a.network) { setKey(uuid()); void refresh(); }
    } finally { setBusy(false); }
  };

  if (!event) return null;
  if (loading && !data) return <Spinner />;
  if (data && !data.event) return <ErrorBox error="O evento precisa estar aberto ou pausado para registrar vendas." />;

  if (done) return (
    <div className="card mx-auto max-w-md p-6 text-center" data-testid="counter-done">
      <p className="text-sm font-bold uppercase tracking-widest text-gray-500">Senha do cliente</p>
      <p className="text-8xl font-black tabular-nums text-dark">{orderNo(done.order_number)}</p>
      <p className="mt-2 text-lg">{brl(done.total_cents)} · {done.payment_status === 'confirmado' ? 'Pago ✅ — já foi para a preparação' : 'Pagamento pendente (confirmar no caixa)'}</p>
      {change !== null && change > 0 && done.payment_status === 'confirmado' && <p className="mt-2 rounded-xl bg-green-50 p-3 text-2xl font-black text-green-800">Troco: {brl(change)}</p>}
      <p className="mt-2 text-sm text-gray-600">Diga ao cliente para acompanhar a senha no painel.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button variant="secondary" onClick={() => setDetail(done.order_id)}><Printer className="h-4 w-4" /> Comprovante</Button>
        <Button size="lg" onClick={reset} data-testid="new-sale"><RotateCcw className="h-4 w-4" /> Nova venda</Button>
      </div>
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} businessName={ctx?.settings?.business_name} eventName={event.name} />
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section>
        <h1 className="mb-3 text-2xl font-extrabold text-dark">Venda no balcão</h1>
        {error && <div className="mb-3"><ErrorBox error={error} onRetry={refresh} /></div>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => {
            const inCart = items.find((i) => i.id === p.id)?.qty ?? 0;
            const max = maxFor(p);
            return (
              <button key={p.id} disabled={max === 0 || inCart >= max} onClick={() => setItems((c) => addProduct(c, p, 1, data?.settings.max_items_per_order))}
                className="card relative overflow-hidden text-left transition active:scale-[.98] disabled:opacity-50" data-testid="counter-product" data-product={p.name}>
                <ProductImage src={p.image_url} alt="" className="h-20 w-full" />
                <div className="p-2">
                  <p className="truncate text-sm font-bold">{p.name}</p>
                  <p className="text-sm font-extrabold text-primary">{brl(p.promo_price_cents ?? p.price_cents)}</p>
                  <p className="text-xs text-gray-500">{p.available ? `Estoque: ${p.stock_available}` : 'Esgotado'}</p>
                </div>
                {inCart > 0 && <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-primary text-sm font-black text-white">{inCart}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <aside className="card h-fit space-y-3 p-4 lg:sticky lg:top-16">
        <h2 className="font-bold text-dark">Pedido</h2>
        {items.length === 0 ? <p className="text-sm text-gray-500">Toque nos produtos para adicionar.</p> : (
          <ul className="divide-y divide-gray-100">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 py-2">
                <span className="flex-1 text-sm font-semibold">{i.name}<br /><span className="font-normal text-gray-500">{brl(i.unit_cents * i.qty)}</span></span>
                <button className="grid h-8 w-8 place-items-center rounded-lg bg-gray-100" onClick={() => setItems((c) => setQty(c, i.id, i.qty - 1))} aria-label={`Menos ${i.name}`}><Minus className="h-4 w-4" /></button>
                <span className="w-6 text-center font-bold">{i.qty}</span>
                <button className="grid h-8 w-8 place-items-center rounded-lg bg-gray-100" disabled={i.qty >= i.max} onClick={() => setItems((c) => setQty(c, i.id, i.qty + 1))} aria-label={`Mais ${i.name}`}><Plus className="h-4 w-4" /></button>
                <button className="grid h-8 w-8 place-items-center rounded-lg text-red-600" onClick={() => setItems((c) => c.filter((x) => x.id !== i.id))} aria-label={`Remover ${i.name}`}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between text-2xl font-black"><span>Total</span><span className="tabular-nums" data-testid="counter-total">{brl(t.total)}</span></div>
        {t.discount > 0 && <p className="text-sm text-green-700">Inclui desconto de {brl(t.discount)}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant={method === 'dinheiro' ? 'primary' : 'secondary'} onClick={() => setMethod('dinheiro')} disabled={!event.allow_cash}><Banknote className="h-4 w-4" /> Dinheiro</Button>
          <Button variant={method === 'pix' ? 'primary' : 'secondary'} onClick={() => setMethod('pix')} disabled={!event.allow_pix}><QrCode className="h-4 w-4" /> Pix</Button>
        </div>
        {canTakePayment && <Toggle checked={paid} onChange={setPaid} label="Pagamento já recebido" description={method === 'pix' ? 'Só marque depois de ver o Pix no app do banco.' : 'Dinheiro recebido agora no balcão.'} />}
        {paid && method === 'dinheiro' && (
          <Field label="Valor recebido" hint={change !== null && change >= 0 ? <span className="text-base font-bold text-green-700">Troco: {brl(change)}</span> : 'Opcional, para calcular o troco'}>
            <input className="input text-lg" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="R$ 0,00" data-testid="counter-received" />
          </Field>
        )}
        {bad && <p className="text-sm font-semibold text-red-700">Valor recebido menor que o total.</p>}
        <Field label="Nome (opcional)"><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Observação (opcional)"><input className="input" value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Button size="lg" className="w-full" disabled={items.length === 0 || bad} loading={busy} onClick={submit} data-testid="counter-submit">Registrar venda {brl(t.total)}</Button>
      </aside>
    </div>
  );
}
