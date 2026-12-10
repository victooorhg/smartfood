import { useEffect, useState } from 'react';
import { Ban, Banknote, Check, ChefHat, Eye, HandCoins, PackageCheck, Printer, QrCode, ShieldCheck, Undo2 } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { brl, dateTime, elapsed, orderNo, parseBRL, timeOnly } from '../../lib/format';
import { METHOD_LABEL, PAYMENT_LABEL, STATUS_BAR, STATUS_LABEL, STATUS_STYLE } from '../../lib/status';
import type { StaffOrder } from '../../lib/types';
import { Badge, Button, Field, Modal, Spinner, useConfirm, useToast } from '../../components/ui';
import { QrImage } from '../../components/common';

export function useOrderActions(onChanged: () => void) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const exec = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try { await fn(); toast(ok); } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(null); onChanged(); }
  };
  return {
    busy,
    advance: (o: StaffOrder, to: 'em_preparacao' | 'pronto' | 'entregue') =>
      exec(o.id, () => rpc('staff_advance_order', { p_order_id: o.id, p_to: to }),
        to === 'em_preparacao' ? `Pedido ${orderNo(o.order_number)} em preparação` : to === 'pronto' ? `Pedido ${orderNo(o.order_number)} pronto!` : `Pedido ${orderNo(o.order_number)} entregue`),
    confirmPayment: (o: StaffOrder, received: number | null) =>
      exec(o.id, () => rpc('staff_confirm_payment', { p_order_id: o.id, p_received_cents: received, p_notes: '' }), `Pagamento do pedido ${orderNo(o.order_number)} confirmado`),
    cancel: async (o: StaffOrder) => {
      const paid = o.payment_status === 'confirmado';
      const r = await confirm({
        title: `Cancelar pedido ${orderNo(o.order_number)}?`, danger: true, confirmText: paid ? 'Cancelar e registrar estorno' : 'Cancelar pedido',
        message: paid
          ? <p>Este pedido <strong>já foi pago</strong>. Será registrado um <strong>estorno de {brl(o.total_cents)}</strong>. Devolva o dinheiro ao cliente (ou faça o Pix de volta) — o sistema não faz isso sozinho.{o.status === 'confirmado' ? ' Os produtos voltam ao estoque.' : ' Como já foi preparado, os produtos NÃO voltam ao estoque.'}</p>
          : <p>Os produtos voltam automaticamente para o estoque.</p>,
        input: { label: 'Motivo (obrigatório)', placeholder: 'Ex.: cliente desistiu', required: true },
      });
      if (!r.ok) return;
      await exec(o.id, () => rpc('staff_cancel_order', { p_order_id: o.id, p_reason: r.value }), `Pedido ${orderNo(o.order_number)} cancelado`);
    },
    authorizeUnpaid: async (o: StaffOrder) => {
      const r = await confirm({
        title: `Liberar preparo sem pagamento (nº ${orderNo(o.order_number)})?`, confirmText: 'Liberar',
        message: 'Use só em casos combinados (ex.: professor que paga depois). A liberação fica registrada com seu nome. A entrega continua exigindo pagamento.',
        input: { label: 'Motivo (obrigatório)', required: true },
      });
      if (!r.ok) return;
      await exec(o.id, () => rpc('staff_authorize_unpaid_prep', { p_order_id: o.id, p_reason: r.value }), 'Preparo liberado e registrado');
    },
  };
}

export function PayModal({ order, onClose, onConfirm }: { order: StaffOrder | null; onClose: () => void; onConfirm: (received: number | null) => void }) {
  const [received, setReceived] = useState('');
  if (!order) return null;
  const cash = order.payment_method === 'dinheiro';
  const r = parseBRL(received);
  const total = order.total_cents ?? 0;
  const invalid = cash && received.trim() !== '' && (r === null || r < total);
  return (
    <Modal open onClose={onClose} title={`Confirmar pagamento — nº ${orderNo(order.order_number)}`}
      footer={<><Button variant="secondary" onClick={onClose}>Voltar</Button>
        <Button disabled={invalid} onClick={() => { onConfirm(cash && r !== null ? r : null); onClose(); }} data-testid="confirm-payment"><Check className="h-4 w-4" /> Confirmar {brl(total)}</Button></>}>
      <div className="space-y-3">
        <p className="text-3xl font-black text-dark">{brl(total)}</p>
        <p className="flex items-center gap-2 font-semibold">{cash ? <Banknote className="h-5 w-5" /> : <QrCode className="h-5 w-5" />} {METHOD_LABEL[order.payment_method]}</p>
        {cash ? (
          <>
            <Field label="Valor recebido (opcional)" hint={order.change_for_cents ? `Cliente pediu troco para ${brl(order.change_for_cents)}` : 'Preencha para calcular o troco.'}>
              <input className="input text-lg" inputMode="decimal" autoFocus value={received} onChange={(e) => setReceived(e.target.value)} placeholder={brl(order.change_for_cents ?? total)} />
            </Field>
            {r !== null && r >= total && <p className="rounded-xl bg-green-50 p-3 text-lg font-bold text-green-800">Troco: {brl(r - total)}</p>}
            {invalid && <p className="text-sm font-semibold text-red-700">Valor menor que o total.</p>}
          </>
        ) : (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><ShieldCheck className="mr-1 inline h-4 w-4" />Confira no aplicativo do banco que o Pix de <strong>{brl(total)}</strong> realmente entrou antes de confirmar.</p>
        )}
      </div>
    </Modal>
  );
}

export function OrderCard({ o, now, actions, onPay, onDetail, compact }: {
  o: StaffOrder; now: number; actions: ReturnType<typeof useOrderActions>; onPay: (o: StaffOrder) => void; onDetail: (o: StaffOrder) => void; compact?: boolean;
}) {
  const { can } = useAuth();
  const busy = actions.busy === o.id;
  const late = o.status !== 'entregue' && o.status !== 'cancelado' && now - new Date(o.created_at).getTime() > 15 * 60_000;
  return (
    <article className="card overflow-hidden" data-testid="order-card" data-order={o.order_number} data-status={o.status}>
      <div className={`h-1.5 ${STATUS_BAR[o.status]}`} />
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-2xl font-black tabular-nums text-dark">{orderNo(o.order_number)}</p>
            <p className="text-xs text-gray-500">{timeOnly(o.created_at)} · <span className={late ? 'font-bold text-red-600' : ''}>{elapsed(o.created_at, now)}</span>{o.channel === 'presencial' && ' · Balcão'}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {o.total_cents !== null && <span className="font-bold tabular-nums">{brl(o.total_cents)}</span>}
            <Badge className={o.payment_status === 'confirmado' ? 'bg-green-50 text-green-800 ring-green-200' : o.payment_status === 'estornado' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
              {METHOD_LABEL[o.payment_method]} · {PAYMENT_LABEL[o.payment_status]}
            </Badge>
          </div>
        </div>
        {o.customer_name && <p className="mt-1 truncate text-sm font-semibold text-gray-800">{o.customer_name}</p>}
        <ul className="mt-2 space-y-0.5 text-sm">
          {o.items.map((i) => <li key={i.name}><strong className="tabular-nums">{i.quantity}×</strong> {i.name}</li>)}
        </ul>
        {o.notes && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-900">Obs.: {o.notes}</p>}
        {o.unpaid_prep_authorized && o.payment_status === 'pendente' && <p className="mt-2 text-xs font-bold text-violet-700">Preparo liberado sem pagamento (autorizado)</p>}
        {o.cancel_reason && <p className="mt-2 text-xs text-red-700">Motivo: {o.cancel_reason}</p>}
        {!compact && <p className="mt-2"><Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge></p>}

        <div className="mt-3 flex flex-wrap gap-2">
          {o.status === 'aguardando_pagamento' && can('financeiro') && <Button size="sm" onClick={() => onPay(o)} loading={busy}><HandCoins className="h-4 w-4" /> Confirmar pagamento</Button>}
          {o.status === 'aguardando_pagamento' && can('admin') && !o.unpaid_prep_authorized && <Button size="sm" variant="secondary" onClick={() => actions.authorizeUnpaid(o)}>Liberar preparo</Button>}
          {(o.status === 'confirmado' || (o.status === 'aguardando_pagamento' && o.unpaid_prep_authorized)) && can('preparacao') &&
            <Button size="sm" variant="dark" loading={busy} onClick={() => actions.advance(o, 'em_preparacao')}><ChefHat className="h-4 w-4" /> Iniciar preparo</Button>}
          {(o.status === 'em_preparacao' || o.status === 'confirmado') && can('preparacao') &&
            <Button size="sm" loading={busy} onClick={() => actions.advance(o, 'pronto')}><Check className="h-4 w-4" /> Pronto</Button>}
          {o.status === 'pronto' && can('atendimento') && (
            o.payment_status === 'confirmado'
              ? <Button size="sm" loading={busy} onClick={() => actions.advance(o, 'entregue')}><PackageCheck className="h-4 w-4" /> Entregar</Button>
              : <span className="text-xs font-bold text-red-700">Pagamento pendente: confirme antes de entregar</span>
          )}
          {o.status === 'pronto' && o.payment_status === 'pendente' && can('financeiro') && <Button size="sm" onClick={() => onPay(o)}><HandCoins className="h-4 w-4" /> Confirmar pagamento</Button>}
          {!['entregue', 'cancelado'].includes(o.status) && (o.payment_status === 'confirmado' ? can('financeiro') : can('atendimento', 'financeiro')) &&
            <Button size="sm" variant="ghost" className="text-red-700" onClick={() => actions.cancel(o)}>{o.payment_status === 'confirmado' ? <Undo2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />} {o.payment_status === 'confirmado' ? 'Cancelar/estornar' : 'Cancelar'}</Button>}
          <Button size="sm" variant="ghost" onClick={() => onDetail(o)} aria-label={`Detalhes do pedido ${o.order_number}`}><Eye className="h-4 w-4" /></Button>
        </div>
      </div>
    </article>
  );
}

interface OrderDetail {
  id: string; order_number: number; status: StaffOrder['status']; payment_status: StaffOrder['payment_status']; payment_method: StaffOrder['payment_method'];
  channel: string; customer_name: string; notes: string; tracking_code: string | null; subtotal_cents: number | null; discount_cents: number | null; total_cents: number | null;
  change_for_cents: number | null; created_at: string; paid_at: string | null; preparing_at: string | null; ready_at: string | null; delivered_at: string | null;
  cancelled_at: string | null; cancel_reason: string | null; unpaid_prep_reason: string | null;
  items: { name: string; quantity: number; unit_price_cents: number | null; line_total_cents: number | null }[];
  payments: { kind: string; method: string; amount_cents: number; received_cents: number | null; change_cents: number | null; notes: string; created_at: string; by: string | null }[] | null;
}

export function OrderDetailModal({ orderId, onClose, businessName = 'SmartFood', eventName = '' }: { orderId: string | null; onClose: () => void; businessName?: string; eventName?: string }) {
  const [d, setD] = useState<OrderDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    setD(null); setErr(null);
    rpc<OrderDetail>('staff_get_order', { p_order_id: orderId })
      .then((x) => { if (alive) setD(x); })
      .catch((e) => { if (alive) setErr(toApiError(e).message); });
    return () => { alive = false; };
  }, [orderId]);
  if (!orderId) return null;
  const trackUrl = d?.tracking_code ? `${window.location.origin}/pedido/${d.tracking_code}` : null;
  return (
    <Modal open onClose={onClose} title={d ? `Pedido nº ${orderNo(d.order_number)}` : 'Pedido'} wide
      footer={d && <Button variant="secondary" onClick={() => printReceipt(d, businessName, eventName)}><Printer className="h-4 w-4" /> Imprimir comprovante</Button>}>
      {err && <p className="text-red-700">{err}</p>}
      {!d && !err && <Spinner />}
      {d && (
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <div className="space-y-2 text-sm">
            <p><Badge className={STATUS_STYLE[d.status]}>{STATUS_LABEL[d.status]}</Badge> <Badge className="bg-gray-50 text-gray-700 ring-gray-200">{METHOD_LABEL[d.payment_method]} · {PAYMENT_LABEL[d.payment_status]}</Badge> <Badge className="bg-gray-50 text-gray-700 ring-gray-200">{d.channel === 'presencial' ? 'Balcão' : 'Online'}</Badge></p>
            {d.customer_name && <p><strong>Cliente:</strong> {d.customer_name}</p>}
            <ul className="divide-y divide-gray-100 rounded-xl ring-1 ring-gray-100">
              {d.items.map((i) => <li key={i.name} className="flex justify-between px-3 py-1.5"><span>{i.quantity}× {i.name}</span>{i.line_total_cents !== null && <span>{brl(i.line_total_cents)}</span>}</li>)}
            </ul>
            {d.total_cents !== null && <p className="text-lg font-bold">Total: {brl(d.total_cents)}{d.discount_cents ? <span className="ml-2 text-sm font-normal text-green-700">(desconto {brl(d.discount_cents)})</span> : null}</p>}
            {d.notes && <p><strong>Obs.:</strong> {d.notes}</p>}
            {d.change_for_cents && <p><strong>Troco para:</strong> {brl(d.change_for_cents)}</p>}
            <p className="text-gray-600">Criado {dateTime(d.created_at)}{d.paid_at && ` · Pago ${timeOnly(d.paid_at)}`}{d.preparing_at && ` · Preparo ${timeOnly(d.preparing_at)}`}{d.ready_at && ` · Pronto ${timeOnly(d.ready_at)}`}{d.delivered_at && ` · Entregue ${timeOnly(d.delivered_at)}`}</p>
            {d.cancelled_at && <p className="text-red-700">Cancelado {dateTime(d.cancelled_at)}: {d.cancel_reason}</p>}
            {d.unpaid_prep_reason && <p className="text-violet-700">Preparo liberado sem pagamento: {d.unpaid_prep_reason}</p>}
            {d.payments && d.payments.length > 0 && (
              <div><p className="font-semibold">Pagamentos</p>
                <ul>{d.payments.map((p, i) => <li key={i} className={p.kind === 'estorno' ? 'text-red-700' : ''}>{p.kind === 'estorno' ? 'Estorno' : 'Pagamento'} {METHOD_LABEL[p.method as 'pix']} {brl(p.amount_cents)}{p.received_cents ? ` (recebido ${brl(p.received_cents)}, troco ${brl(p.change_cents)})` : ''} — {timeOnly(p.created_at)} {p.by ? `por ${p.by}` : ''}</li>)}</ul>
              </div>
            )}
          </div>
          {trackUrl && (
            <div className="text-center">
              <QrImage value={trackUrl} size={150} />
              <p className="mt-1 max-w-[160px] text-xs text-gray-500">Cliente pode escanear para acompanhar o pedido</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

export function printReceipt(d: OrderDetail, business: string, eventName: string) {
  const w = window.open('', '_blank', 'width=380,height=600');
  if (!w) return;
  const items = d.items.map((i) => `<tr><td>${i.quantity}x ${esc(i.name)}</td><td style="text-align:right">${i.line_total_cents !== null ? brl(i.line_total_cents) : ''}</td></tr>`).join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pedido ${orderNo(d.order_number)}</title>
  <style>body{font-family:system-ui,sans-serif;width:72mm;margin:0 auto;padding:8px;color:#000}h1{font-size:18px;margin:0;text-align:center}
  .n{font-size:46px;font-weight:900;text-align:center;margin:6px 0}table{width:100%;font-size:13px;border-collapse:collapse}td{padding:2px 0}
  .t{font-size:16px;font-weight:800;border-top:1px dashed #000;margin-top:6px;padding-top:6px;display:flex;justify-content:space-between}
  p{font-size:12px;margin:4px 0;text-align:center}</style></head><body>
  <h1>${esc(business)}</h1><p>${esc(eventName)}</p><p>PEDIDO Nº</p><div class="n">${orderNo(d.order_number)}</div>
  ${d.customer_name ? `<p><b>${esc(d.customer_name)}</b></p>` : ''}<table>${items}</table>
  ${d.total_cents !== null ? `<div class="t"><span>Total</span><span>${brl(d.total_cents)}</span></div>` : ''}
  <p>${METHOD_LABEL[d.payment_method]} · ${PAYMENT_LABEL[d.payment_status]}</p><p>${dateTime(d.created_at)}</p>
  ${d.notes ? `<p>Obs.: ${esc(d.notes)}</p>` : ''}<p>Aguarde sua senha no painel. Obrigado!</p></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}
