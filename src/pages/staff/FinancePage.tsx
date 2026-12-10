import { useState } from 'react';
import { Ban, HandCoins, Lock, Plus, Unlock } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData, useNow } from '../../lib/hooks';
import { brl, dateTime, elapsed, orderNo, parseBRL, timeOnly } from '../../lib/format';
import type { StaffOrder } from '../../lib/types';
import { Badge, Button, ErrorBox, Field, Modal, Spinner, StatCard, Toggle, useConfirm, useToast } from '../../components/ui';
import { PayModal, useOrderActions } from './orderUi';
import { useStaffOrders } from './useStaffOrders';

interface CashTotals { opening_cents: number; cash_in_cents: number; cash_refund_cents: number; cash_expenses_cents: number; pix_in_cents: number; pix_refund_cents: number }
interface CashSession { id: string; opened_at: string; opening_cents: number; closed_at: string | null; expected_cents: number | null; counted_cents: number | null; pix_counted_cents: number | null; difference_cents: number | null; notes: string; opened_by_name?: string; closed_by_name?: string }
interface CashStatus { open: (CashSession & { totals: CashTotals; expected_cash_cents: number }) | null; history: CashSession[] }
interface Pay { id: string; kind: string; method: string; amount_cents: number; received_cents: number | null; change_cents: number | null; notes: string; created_at: string; order_number: number; by: string | null }
interface Exp { id: string; description: string; category: string; amount_cents: number; is_investment: boolean; paid_with_cash: boolean; voided: boolean; void_reason: string | null; created_at: string; by: string | null }
const CATS: Record<string, string> = { insumos: 'Insumos/ingredientes', embalagens: 'Embalagens', decoracao: 'Decoração', marketing: 'Marketing', transporte: 'Transporte', outros: 'Outros' };

export default function FinancePage() {
  const { eventId, event } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const cash = useLiveData<CashStatus>(() => rpc<CashStatus>('fin_cash_status', { p_event_id: eventId }), [eventId], { pollMs: 10000 });
  const lists = useLiveData<{ payments: Pay[]; expenses: Exp[] }>(() => rpc('fin_list', { p_event_id: eventId }), [eventId], { pollMs: 10000 });
  const orders = useStaffOrders();
  const actions = useOrderActions(() => { void orders.refresh(); void cash.refresh(); void lists.refresh(); });
  const now = useNow(15000);
  const [payFor, setPayFor] = useState<StaffOrder | null>(null);
  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [expModal, setExpModal] = useState(false);
  const pending = (orders.data ?? []).filter((o) => o.payment_status === 'pendente' && o.status !== 'cancelado');
  const refreshAll = () => { void cash.refresh(); void lists.refresh(); };

  const voidExp = async (e: Exp) => {
    const r = await confirm({ title: `Anular despesa "${e.description}"?`, input: { label: 'Motivo', required: true }, danger: true, confirmText: 'Anular' });
    if (!r.ok) return;
    try { await rpc('fin_void_expense', { p_expense_id: e.id, p_reason: r.value }); toast('Despesa anulada'); refreshAll(); } catch (x) { toast(toApiError(x).message, 'error'); }
  };

  if (cash.loading && !cash.data) return <Spinner />;
  if (!cash.data) return <ErrorBox error={cash.error ?? 'Erro'} onRetry={cash.refresh} />;
  const o = cash.data.open;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-dark">Financeiro e caixa</h1>

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">Caixa</h2>
          {o ? <Button variant="dark" onClick={() => setCloseModal(true)} data-testid="close-cash"><Lock className="h-4 w-4" /> Fechar caixa</Button>
            : <Button onClick={() => setOpenModal(true)} disabled={event?.status === 'encerrado'} data-testid="open-cash"><Unlock className="h-4 w-4" /> Abrir caixa</Button>}
        </div>
        {o ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label="Troco inicial" value={brl(o.opening_cents)} hint={`aberto ${timeOnly(o.opened_at)}`} />
            <StatCard label="Dinheiro recebido" value={brl(o.totals.cash_in_cents)} tone="good" />
            <StatCard label="Saídas (estornos + despesas)" value={brl(o.totals.cash_refund_cents + o.totals.cash_expenses_cents)} tone="warn" />
            <StatCard label="Dinheiro esperado na gaveta" value={<span data-testid="expected-cash">{brl(o.expected_cash_cents)}</span>} />
            <StatCard label="Pix recebido (conferir no banco)" value={brl(o.totals.pix_in_cents - o.totals.pix_refund_cents)} />
          </div>
        ) : <p className="text-sm text-gray-600">Caixa fechado. Abra o caixa informando o dinheiro de troco antes de começar a vender. Pagamentos registrados ficam ligados ao caixa aberto.</p>}
        {cash.data.history.length > 0 && (
          <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Caixas fechados ({cash.data.history.length})</summary>
            <ul className="mt-2 space-y-1">{cash.data.history.map((h) => (
              <li key={h.id} className="rounded-lg bg-gray-50 p-2">{dateTime(h.opened_at)} → {dateTime(h.closed_at)} · esperado {brl(h.expected_cents)} · contado {brl(h.counted_cents)} ·{' '}
                <strong className={h.difference_cents === 0 ? 'text-green-700' : 'text-red-700'}>diferença {brl(h.difference_cents)}</strong>{h.pix_counted_cents !== null && ` · Pix conferido ${brl(h.pix_counted_cents)}`}{h.notes && ` · ${h.notes}`}</li>))}</ul>
          </details>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-lg font-bold">Pagamentos a confirmar ({pending.length})</h2>
        <div className="divide-y divide-gray-100">
          {pending.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 py-2" data-testid="pending-payment" data-order={p.order_number}>
              <span className="w-16 text-2xl font-black">{orderNo(p.order_number)}</span>
              <span className="flex-1 text-sm">{p.customer_name || 'Sem nome'} · {p.payment_method === 'pix' ? 'Pix' : 'Dinheiro'} · há {elapsed(p.created_at, now)}{p.status !== 'aguardando_pagamento' && <Badge className="ml-1 bg-violet-50 text-violet-700 ring-violet-200">já em preparo</Badge>}</span>
              <strong className="tabular-nums">{brl(p.total_cents)}</strong>
              <Button size="sm" onClick={() => setPayFor(p)}><HandCoins className="h-4 w-4" /> Confirmar</Button>
              <Button size="sm" variant="ghost" className="text-red-700" onClick={() => actions.cancel(p)}><Ban className="h-4 w-4" /> Cancelar</Button>
            </div>
          ))}
          {pending.length === 0 && <p className="py-2 text-sm text-gray-500">Nenhum pagamento pendente.</p>}
        </div>
      </section>

      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">Despesas</h2><Button size="sm" onClick={() => setExpModal(true)} data-testid="add-expense"><Plus className="h-4 w-4" /> Registrar despesa</Button></div>
        <table className="w-full text-sm"><tbody className="divide-y divide-gray-100">
          {(lists.data?.expenses ?? []).map((e) => (
            <tr key={e.id} className={e.voided ? 'text-gray-400 line-through' : ''}>
              <td className="py-2">{dateTime(e.created_at)}</td><td>{e.description}<span className="block text-xs text-gray-500">{CATS[e.category]}{e.is_investment && ' · investimento inicial'}{e.paid_with_cash && ' · saiu do caixa'}{e.by && ` · ${e.by}`}</span></td>
              <td className="text-right font-semibold tabular-nums">{brl(e.amount_cents)}</td>
              <td className="text-right">{!e.voided && <Button size="sm" variant="ghost" onClick={() => voidExp(e)}>Anular</Button>}</td>
            </tr>))}
          {(lists.data?.expenses ?? []).length === 0 && <tr><td className="py-2 text-gray-500">Nenhuma despesa registrada.</td></tr>}
        </tbody></table>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-lg font-bold">Histórico de pagamentos e estornos</h2>
        <div className="max-h-96 overflow-y-auto"><table className="w-full text-sm"><tbody className="divide-y divide-gray-100">
          {(lists.data?.payments ?? []).map((p) => (
            <tr key={p.id} className={p.kind === 'estorno' ? 'text-red-700' : ''}>
              <td className="py-1.5">{timeOnly(p.created_at)}</td><td>Pedido {orderNo(p.order_number)}</td><td>{p.kind === 'estorno' ? 'Estorno' : 'Pagamento'} · {p.method === 'pix' ? 'Pix' : 'Dinheiro'}</td>
              <td className="text-right tabular-nums">{p.kind === 'estorno' ? '−' : ''}{brl(p.amount_cents)}</td><td className="text-right text-xs text-gray-500">{p.by}</td></tr>))}
        </tbody></table></div>
      </section>

      <PayModal order={payFor} onClose={() => setPayFor(null)} onConfirm={(r) => payFor && actions.confirmPayment(payFor, r)} />
      {openModal && <OpenCash onClose={() => setOpenModal(false)} onDone={() => { setOpenModal(false); refreshAll(); }} eventId={eventId!} />}
      {closeModal && o && <CloseCash session={o} onClose={() => setCloseModal(false)} onDone={() => { setCloseModal(false); refreshAll(); }} />}
      {expModal && <ExpenseModal eventId={eventId!} onClose={() => setExpModal(false)} onDone={() => { setExpModal(false); refreshAll(); }} />}
    </div>
  );
}

function OpenCash({ eventId, onClose, onDone }: { eventId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState('');
  const c = parseBRL(v || '0');
  const go = async () => {
    try { await rpc('fin_open_cash', { p_event_id: eventId, p_opening_cents: c, p_notes: '' }); toast('Caixa aberto'); onDone(); } catch (x) { toast(toApiError(x).message, 'error'); }
  };
  return (
    <Modal open onClose={onClose} title="Abrir caixa" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={c === null} onClick={go} data-testid="confirm-open-cash">Abrir caixa</Button></>}>
      <Field label="Dinheiro para troco (valor inicial)" hint="Conte as notas e moedas antes de começar."><input className="input text-lg" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="R$ 0,00" autoFocus data-testid="opening-cents" /></Field>
    </Modal>
  );
}

function CloseCash({ session, onClose, onDone }: { session: NonNullable<CashStatus['open']>; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [counted, setCounted] = useState('');
  const [pix, setPix] = useState('');
  const [notes, setNotes] = useState('');
  const c = parseBRL(counted); const p = pix.trim() ? parseBRL(pix) : null;
  const go = async () => {
    try {
      const r = await rpc<{ difference_cents: number }>('fin_close_cash', { p_session_id: session.id, p_counted_cents: c, p_pix_counted_cents: p, p_notes: notes });
      toast(r.difference_cents === 0 ? 'Caixa fechado e conferido: tudo certo!' : `Caixa fechado com diferença de ${brl(r.difference_cents)}`, r.difference_cents === 0 ? 'success' : 'info'); onDone();
    } catch (x) { toast(toApiError(x).message, 'error'); }
  };
  return (
    <Modal open onClose={onClose} title="Fechar caixa" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={c === null} onClick={go} data-testid="confirm-close-cash">Fechar caixa</Button></>}>
      <div className="space-y-3">
        <p>Dinheiro esperado na gaveta: <strong className="text-xl">{brl(session.expected_cash_cents)}</strong></p>
        <Field label="Dinheiro contado na gaveta"><input className="input text-lg" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} autoFocus data-testid="counted-cents" /></Field>
        {c !== null && <p className={`font-bold ${c - session.expected_cash_cents === 0 ? 'text-green-700' : 'text-red-700'}`}>Diferença: {brl(c - session.expected_cash_cents)}</p>}
        <Field label="Pix conferido no extrato do banco (opcional)" hint={`Sistema registrou ${brl(session.totals.pix_in_cents - session.totals.pix_refund_cents)} em Pix.`}><input className="input" inputMode="decimal" value={pix} onChange={(e) => setPix(e.target.value)} /></Field>
        <Field label="Observações"><input className="input" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ExpenseModal({ eventId, onClose, onDone }: { eventId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [d, setD] = useState(''); const [cat, setCat] = useState('insumos'); const [amount, setAmount] = useState('');
  const [inv, setInv] = useState(false); const [fromCash, setFromCash] = useState(false);
  const [key] = useState(() => crypto.randomUUID()); const [busy, setBusy] = useState(false);
  const a = parseBRL(amount);
  const go = async () => {
    setBusy(true);
    try { await rpc('fin_add_expense', { p_event_id: eventId, p_description: d, p_category: cat, p_amount_cents: a, p_is_investment: inv, p_paid_with_cash: fromCash, p_idempotency_key: key }, { retries: 2 }); toast('Despesa registrada'); onDone(); }
    catch (x) { toast(toApiError(x).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Registrar despesa" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!a || a <= 0 || d.trim().length < 2} onClick={go} data-testid="save-expense">Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Descrição"><input className="input" maxLength={200} value={d} onChange={(e) => setD(e.target.value)} placeholder="Ex.: guardanapos e copos" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Categoria"><select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Valor (R$)"><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        </div>
        <Toggle checked={inv} onChange={setInv} label="É o investimento inicial (compra das mercadorias)" description="Aparece no relatório como 'Investimento', mas NÃO é descontado de novo do lucro, pois o custo de cada produto vendido já é contado." />
        <Toggle checked={fromCash} onChange={setFromCash} label="Pago com dinheiro do caixa" description="Desconta do dinheiro esperado na gaveta." />
      </div>
    </Modal>
  );
}
