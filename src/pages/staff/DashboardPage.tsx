import { useState } from 'react';
import { AlertTriangle, ChefHat, CircleDollarSign, Clock, PackageCheck, ReceiptText, ShoppingBag, Star, TrendingUp, XCircle } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { brl, minutesFromSeconds, pct } from '../../lib/format';
import { paymentRows, revCostRows, statusRows, type Summary } from '../../lib/report';
import { ErrorBox, Spinner, StatCard } from '../../components/ui';
import { ConnectionPill } from '../../components/common';
import { ChartCard, HBars, TimeLine, VBars } from '../../components/charts';
import { filterArgs, NO_FILTERS, ReportFilters, type Filters } from '../../components/ReportFilters';

export default function DashboardPage() {
  const { eventId, event } = useAuth();
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const { data, error, loading, refresh, realtime, lastUpdate } = useLiveData<Summary>(() => rpc<Summary>('report_summary', filterArgs(eventId, f)),
    [eventId, f.from, f.to, f.category, f.status], { pollMs: 15000, realtimeTables: ['orders'], realtimeFilter: `event_id=eq.${eventId}` });
  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error ?? 'Erro'} onRetry={refresh} />;
  const k = data.kpis; const st = k.by_status ?? ({} as Summary['kpis']['by_status']);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Painel — {event?.name}</h1>
        <ConnectionPill realtime={realtime} error={error} lastUpdate={lastUpdate} />
      </div>
      <ReportFilters v={f} onChange={setF} categories={data.categories} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6" data-testid="kpis">
        <StatCard label="Total de pedidos" value={k.total_orders} icon={<ShoppingBag className="h-4 w-4" />} />
        <StatCard label="Aguardando pagamento" value={st.aguardando_pagamento ?? 0} tone={(st.aguardando_pagamento ?? 0) > 0 ? 'warn' : 'default'} icon={<CircleDollarSign className="h-4 w-4" />} />
        <StatCard label="Em preparação" value={(st.confirmado ?? 0) + (st.em_preparacao ?? 0)} hint={`${st.confirmado ?? 0} na fila · ${st.em_preparacao ?? 0} preparando`} icon={<ChefHat className="h-4 w-4" />} />
        <StatCard label="Prontos" value={st.pronto ?? 0} icon={<PackageCheck className="h-4 w-4" />} />
        <StatCard label="Entregues" value={st.entregue ?? 0} tone="good" icon={<PackageCheck className="h-4 w-4" />} />
        <StatCard label="Cancelados" value={st.cancelado ?? 0} tone={(st.cancelado ?? 0) > 0 ? 'bad' : 'default'} icon={<XCircle className="h-4 w-4" />} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Faturamento confirmado" value={<span data-testid="kpi-net">{brl(k.net_revenue_cents)}</span>} hint={k.refund_cents ? `pagos ${brl(k.paid_cents)} − estornos ${brl(k.refund_cents)}` : 'somente pagamentos confirmados'} tone="good" />
        <StatCard label="Valores pendentes" value={brl(k.pending_cents)} hint="pedidos ainda não pagos" tone={k.pending_cents > 0 ? 'warn' : 'default'} />
        <StatCard label="Custo dos produtos vendidos" value={brl(k.cogs_cents)} />
        <StatCard label="Lucro bruto estimado" value={brl(k.gross_profit_cents)} hint={`margem bruta ${pct(k.gross_margin_pct)}`} icon={<TrendingUp className="h-4 w-4" />} />
        <StatCard label="Resultado estimado" value={brl(k.result_cents)} hint={`após despesas · margem ${pct(k.margin_pct)}`} tone={k.result_cents >= 0 ? 'good' : 'bad'} />
        <StatCard label="Ticket médio" value={brl(k.avg_ticket_cents)} hint={`${k.paid_orders} venda(s) paga(s)`} icon={<ReceiptText className="h-4 w-4" />} />
        <StatCard label="Itens vendidos" value={k.items_sold} />
        <StatCard label="Mais vendido" value={<span className="text-lg">{data.top_products[0]?.name ?? '—'}</span>} hint={data.top_products[0] ? `${data.top_products[0].quantity} un.` : undefined} />
        <StatCard label="Tempo médio de preparo" value={minutesFromSeconds(k.avg_prep_seconds)} hint={`espera total: ${minutesFromSeconds(k.avg_wait_seconds)}`} icon={<Clock className="h-4 w-4" />} />
        <StatCard label="Avaliação média" value={k.reviews.overall ? `${Number(k.reviews.overall).toFixed(1).replace('.', ',')} ★` : '—'} hint={`${k.reviews.count} avaliação(ões)`} icon={<Star className="h-4 w-4" />} />
        <StatCard label="Estoque baixo / esgotado" value={data.low_stock.length} tone={data.low_stock.length ? 'warn' : 'default'} icon={<AlertTriangle className="h-4 w-4" />}
          hint={data.low_stock.slice(0, 3).map((x) => `${x.name} (${x.stock_available})`).join(', ') || 'tudo ok'} />
        <StatCard label="Despesas adicionais" value={brl(k.expenses_cents)} hint={k.investment_cents ? `investimento inicial: ${brl(k.investment_cents)}` : undefined} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <ChartCard title="Pedidos ao longo do tempo (a cada 15 min)" empty={!data.timeline.length}><TimeLine data={data.timeline} k="t" v="orders" /></ChartCard>
        <ChartCard title="Faturamento confirmado por horário" empty={!data.by_hour.length} table={data.by_hour.map((h) => ({ label: h.hour, value: brl(h.revenue_cents) }))}><VBars data={data.by_hour} k="hour" v="revenue_cents" f="money" /></ChartCard>
        <ChartCard title="Produtos mais vendidos (unidades pagas)" empty={!data.top_products.length}><HBars data={data.top_products.slice(0, 8)} k="name" v="quantity" /></ChartCard>
        <ChartCard title="Receita por categoria" empty={!data.by_category.length}><HBars data={data.by_category} k="name" v="revenue_cents" f="money" /></ChartCard>
        <ChartCard title="Recebido por forma de pagamento" empty={!data.by_payment.length}><HBars data={paymentRows(data)} k="name" v="value" f="money" /></ChartCard>
        <ChartCard title="Pedidos por status"><HBars data={statusRows(data)} k="name" v="value" /></ChartCard>
        <ChartCard title="Receita líquida × custos × despesas"><HBars data={revCostRows(data)} k="name" v="value" f="money" /></ChartCard>
      </div>
      <p className="text-xs text-gray-500">Faturamento confirmado considera apenas pagamentos confirmados pela equipe, menos estornos. Pedidos aguardando pagamento aparecem só em “Valores pendentes”.</p>
    </div>
  );
}
