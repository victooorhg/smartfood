import { useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, EyeOff, History, PackagePlus, Pencil, Plus, Wrench } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { brl, centsToInput, dateTime, parseBRL } from '../../lib/format';
import { Badge, Button, ErrorBox, Field, Modal, Spinner, Toggle, useToast } from '../../components/ui';
import { ProductImage } from '../../components/common';

export interface EP {
  id: string; event_id: string; product_id: string; product_name: string; product_active: boolean; image_url: string | null; category_name: string | null;
  price_cents: number; promo_price_cents: number | null; cost_cents: number; stock_initial: number; stock_available: number; stock_min: number;
  max_per_order: number; is_featured: boolean; is_available: boolean; is_visible: boolean; sort_order: number; sold: number; restocked: number; adjusted: number; is_combo: boolean;
}
interface Movement { id: string; kind: string; quantity: number; stock_after: number; reason: string; created_at: string; product_name: string; by: string | null; order_number: number | null }
const KIND_LABEL: Record<string, string> = { estoque_inicial: 'Estoque inicial', reposicao: 'Reposição', ajuste: 'Correção', venda: 'Venda', devolucao: 'Devolução' };

export default function StockPage() {
  const { eventId, event } = useAuth();
  const toast = useToast();
  const { data, error, loading, refresh, realtime } = useLiveData<EP[]>(() => rpc<EP[]>('admin_get_event_products', { p_event_id: eventId }), [eventId],
    { pollMs: 8000, realtimeTables: ['event_products'], realtimeFilter: `event_id=eq.${eventId}` });
  const [edit, setEdit] = useState<Partial<EP> | null>(null);
  const [adjust, setAdjust] = useState<EP | null>(null);
  const [showMov, setShowMov] = useState(false);
  const closed = event?.status === 'encerrado';

  const move = async (idx: number, dir: -1 | 1) => {
    const list = [...(data ?? [])]; const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    try { await rpc('admin_reorder_event_products', { p_event_id: eventId, p_ids: list.map((x) => x.id) }); void refresh(); } catch (e) { toast(toApiError(e).message, 'error'); }
  };
  const quick = async (ep: EP, patch: Partial<EP>, msg: string) => {
    try { await rpc('admin_save_event_product', { p: { ...ep, ...patch } }); toast(msg); void refresh(); } catch (e) { toast(toApiError(e).message, 'error'); }
  };

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error ?? 'Erro'} onRetry={refresh} />;
  const low = data.filter((x) => x.is_visible && x.stock_available > 0 && x.stock_available <= x.stock_min);
  const out = data.filter((x) => x.is_visible && x.stock_available === 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Estoque e cardápio do evento</h1>
        {realtime && <Badge className="bg-green-50 text-green-800 ring-green-200">Ao vivo</Badge>}
        <Button variant="secondary" onClick={() => setShowMov(true)}><History className="h-4 w-4" /> Movimentações</Button>
        {!closed && <Button onClick={() => setEdit({ event_id: eventId!, is_available: true, is_visible: true, max_per_order: 10, stock_min: 5 })} data-testid="add-event-product"><Plus className="h-4 w-4" /> Adicionar produto</Button>}
      </div>
      {closed && <p className="rounded-xl bg-gray-100 p-3 text-sm">Evento encerrado: somente consulta.</p>}
      {(low.length > 0 || out.length > 0) && (
        <div className="flex flex-wrap gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" role="status">
          <AlertTriangle className="h-5 w-5" />
          {out.length > 0 && <span><strong>Esgotados:</strong> {out.map((x) => x.product_name).join(', ')}.</span>}
          {low.length > 0 && <span><strong>Estoque baixo:</strong> {low.map((x) => `${x.product_name} (${x.stock_available})`).join(', ')}.</span>}
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr>
            <th className="p-3">Ordem</th><th className="p-3">Produto</th><th className="p-3">Preço</th><th className="p-3">Custo</th>
            <th className="p-3">Disponível</th><th className="p-3">Inicial / repos. / correção / vendido</th><th className="p-3">Situação</th><th className="p-3" /></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {data.map((ep, i) => (
              <tr key={ep.id} className={!ep.is_visible ? 'opacity-50' : ''} data-testid="stock-row" data-product={ep.product_name}>
                <td className="p-3"><div className="flex"><button className="p-1" onClick={() => move(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></button><button className="p-1" onClick={() => move(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></button></div></td>
                <td className="p-3"><div className="flex items-center gap-2"><ProductImage src={ep.image_url} alt="" className="h-10 w-10 rounded-lg" /><div><p className="font-semibold">{ep.product_name}</p><p className="text-xs text-gray-500">{ep.category_name ?? 'Sem categoria'}{ep.is_featured && ' · ⭐ destaque'}</p></div></div></td>
                <td className="whitespace-nowrap p-3 tabular-nums">{ep.promo_price_cents !== null ? <><strong className="text-red-700">{brl(ep.promo_price_cents)}</strong> <s className="text-gray-400">{brl(ep.price_cents)}</s></> : brl(ep.price_cents)}</td>
                <td className="whitespace-nowrap p-3 tabular-nums">{brl(ep.cost_cents)}</td>
                <td className="whitespace-nowrap p-3"><span className={`text-xl font-black tabular-nums ${ep.stock_available === 0 ? 'text-red-600' : ep.stock_available <= ep.stock_min ? 'text-amber-600' : 'text-dark'}`} data-testid="stock-available">{ep.stock_available}</span><span className="text-xs text-gray-500"> (mín. {ep.stock_min})</span></td>
                <td className="p-3 tabular-nums text-gray-600">{ep.stock_initial} / +{ep.restocked} / {ep.adjusted >= 0 ? '+' : ''}{ep.adjusted} / {ep.sold}</td>
                <td className="p-3 space-x-1">
                  {!ep.is_visible ? <Badge className="bg-gray-100 text-gray-600 ring-gray-300">Fora do cardápio</Badge> : !ep.is_available ? <Badge className="bg-red-50 text-red-700 ring-red-200">Indisponível</Badge> : ep.stock_available === 0 ? <Badge className="bg-red-50 text-red-700 ring-red-200">Esgotado</Badge> : <Badge className="bg-green-50 text-green-800 ring-green-200">À venda</Badge>}
                </td>
                <td className="p-3"><div className="flex flex-wrap justify-end gap-1">
                  {!closed && <Button size="sm" onClick={() => setAdjust(ep)} data-testid="adjust-stock"><PackagePlus className="h-4 w-4" /> Estoque</Button>}
                  {!closed && <Button size="sm" variant="secondary" onClick={() => setEdit(ep)} aria-label={`Editar ${ep.product_name}`}><Pencil className="h-4 w-4" /></Button>}
                  {!closed && <Button size="sm" variant="ghost" onClick={() => quick(ep, { is_available: !ep.is_available }, ep.is_available ? 'Marcado como indisponível' : 'Disponível novamente')}>{ep.is_available ? 'Pausar venda' : 'Liberar venda'}</Button>}
                  {!closed && <Button size="sm" variant="ghost" onClick={() => quick(ep, { is_visible: !ep.is_visible }, ep.is_visible ? 'Retirado do cardápio' : 'Voltou ao cardápio')} aria-label="Mostrar/ocultar"><EyeOff className="h-4 w-4" /></Button>}
                </div></td>
              </tr>
            ))}
            {data.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-gray-500">Nenhum produto neste evento. Clique em “Adicionar produto”.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <EventProductModal ep={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void refresh(); }} existing={data.map((x) => x.product_id)} />}
      {adjust && <AdjustModal ep={adjust} onClose={() => setAdjust(null)} onSaved={() => { setAdjust(null); void refresh(); }} />}
      {showMov && <MovementsModal eventId={eventId!} onClose={() => setShowMov(false)} />}
    </div>
  );
}

function EventProductModal({ ep, onClose, onSaved, existing }: { ep: Partial<EP>; onClose: () => void; onSaved: () => void; existing: string[] }) {
  const toast = useToast();
  const isNew = !ep.id;
  const { data: catalog } = useLiveData<{ products: { id: string; name: string; default_price_cents: number; default_cost_cents: number; active: boolean }[] }>(() => rpc('admin_list_catalog'), [], { pollMs: 600000, enabled: isNew });
  const [v, setV] = useState(ep);
  const [price, setPrice] = useState(centsToInput(ep.price_cents));
  const [promo, setPromo] = useState(centsToInput(ep.promo_price_cents));
  const [cost, setCost] = useState(centsToInput(ep.cost_cents ?? 0));
  const [initial, setInitial] = useState('0');
  const [busy, setBusy] = useState(false);
  const pc = parseBRL(price); const pr = promo.trim() ? parseBRL(promo) : null; const cc = parseBRL(cost || '0');
  const valid = !!v.product_id && pc !== null && cc !== null && (promo.trim() === '' || (pr !== null && pr < pc));
  const choose = (id: string) => {
    const p = catalog?.products.find((x) => x.id === id);
    setV({ ...v, product_id: id });
    if (p) { setPrice(centsToInput(p.default_price_cents)); setCost(centsToInput(p.default_cost_cents)); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await rpc('admin_save_event_product', { p: { ...v, price_cents: pc, promo_price_cents: pr, cost_cents: cc, ...(isNew ? { stock_initial: Number(initial) || 0 } : {}) } });
      toast('Salvo'); onSaved();
    } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'Adicionar produto ao evento' : `Editar ${ep.product_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!valid} onClick={save} data-testid="save-event-product">Salvar</Button></>}>
      <div className="space-y-3">
        {isNew && <Field label="Produto do catálogo"><select className="input" value={v.product_id ?? ''} onChange={(e) => choose(e.target.value)} data-testid="pick-product">
          <option value="">Escolha…</option>{catalog?.products.filter((p) => p.active && !existing.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <div className="grid grid-cols-3 gap-2">
          <Field label="Preço (R$)"><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="Promoção (R$)" hint="Vazio = sem promoção"><input className="input" inputMode="decimal" value={promo} onChange={(e) => setPromo(e.target.value)} /></Field>
          <Field label="Custo (R$)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        </div>
        {pr !== null && pc !== null && pr >= pc && <p className="text-sm text-red-700">A promoção precisa ser menor que o preço.</p>}
        <div className="grid grid-cols-3 gap-2">
          {isNew && <Field label="Estoque inicial"><input className="input" type="number" min={0} value={initial} onChange={(e) => setInitial(e.target.value)} data-testid="initial-stock" /></Field>}
          <Field label="Estoque mínimo" hint="Alerta de estoque baixo"><input className="input" type="number" min={0} value={v.stock_min ?? 0} onChange={(e) => setV({ ...v, stock_min: Number(e.target.value) })} /></Field>
          <Field label="Máx. por pedido"><input className="input" type="number" min={1} max={100} value={v.max_per_order ?? 10} onChange={(e) => setV({ ...v, max_per_order: Number(e.target.value) })} /></Field>
        </div>
        {!isNew && <p className="text-sm text-gray-500">Para mudar a quantidade em estoque use o botão <strong>Estoque</strong> (fica registrado no histórico).</p>}
        <Toggle checked={!!v.is_featured} onChange={(x) => setV({ ...v, is_featured: x })} label="Destaque no cardápio" />
        <Toggle checked={v.is_available ?? true} onChange={(x) => setV({ ...v, is_available: x })} label="Disponível para venda" />
      </div>
    </Modal>
  );
}

function AdjustModal({ ep, onClose, onSaved }: { ep: EP; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<'reposicao' | 'ajuste'>('reposicao');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const n = Math.trunc(Number(qty));
  const delta = kind === 'reposicao' ? Math.abs(n) : n;
  const valid = Number.isFinite(n) && n !== 0 && (kind === 'reposicao' ? n > 0 : reason.trim().length >= 3) && ep.stock_available + delta >= 0;
  const save = async () => {
    setBusy(true);
    try {
      await rpc('admin_adjust_stock', { p_event_product_id: ep.id, p_delta: delta, p_kind: kind, p_reason: reason.trim(), p_idempotency_key: key }, { retries: 2 });
      toast('Estoque atualizado'); onSaved();
    } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Estoque — ${ep.product_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!valid} onClick={save} data-testid="save-adjust">Confirmar</Button></>}>
      <p className="mb-3 text-lg">Disponível agora: <strong className="text-2xl">{ep.stock_available}</strong></p>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button variant={kind === 'reposicao' ? 'primary' : 'secondary'} onClick={() => setKind('reposicao')}><PackagePlus className="h-4 w-4" /> Reposição</Button>
        <Button variant={kind === 'ajuste' ? 'primary' : 'secondary'} onClick={() => setKind('ajuste')}><Wrench className="h-4 w-4" /> Correção</Button>
      </div>
      <Field label={kind === 'reposicao' ? 'Quantidade que chegou' : 'Quantidade (use negativo para retirar, ex.: -2)'}>
        <input className="input text-lg" type="number" value={qty} onChange={(e) => setQty(e.target.value)} data-testid="adjust-qty" />
      </Field>
      <Field label={kind === 'ajuste' ? 'Justificativa (obrigatória)' : 'Observação (opcional)'} className="mt-3">
        <input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'ajuste' ? 'Ex.: 2 coxinhas caíram no chão' : 'Ex.: nova fornada'} />
      </Field>
      {Number.isFinite(n) && n !== 0 && <p className="mt-3 text-sm">Ficará com <strong>{ep.stock_available + delta}</strong> unidade(s).</p>}
    </Modal>
  );
}

function MovementsModal({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const { data } = useLiveData<Movement[]>(() => rpc<Movement[]>('admin_list_movements', { p_event_id: eventId, p_limit: 300 }), [eventId], { pollMs: 15000 });
  return (
    <Modal open wide onClose={onClose} title="Movimentações de estoque (últimas 300)">
      {!data ? <Spinner /> : (
        <table className="w-full text-sm"><thead className="text-left text-xs uppercase text-gray-500"><tr><th className="py-1">Quando</th><th>Produto</th><th>Tipo</th><th>Qtd.</th><th>Saldo</th><th>Motivo</th></tr></thead>
          <tbody className="divide-y divide-gray-100">{data.map((m) => (
            <tr key={m.id}><td className="py-1.5">{dateTime(m.created_at)}</td><td>{m.product_name}</td><td>{KIND_LABEL[m.kind] ?? m.kind}</td>
              <td className={m.quantity < 0 ? 'text-red-700' : 'text-green-700'}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td><td>{m.stock_after}</td>
              <td className="text-gray-600">{m.reason}{m.by ? ` — ${m.by}` : ''}</td></tr>))}</tbody></table>
      )}
    </Modal>
  );
}
