import { Printer } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { brl, dateOnly, dateTime, minutesFromSeconds, pct } from '../../lib/format';
import { revCostRows, type Summary } from '../../lib/report';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { Logo } from '../../components/common';
import { ChartCard, HBars, VBars } from '../../components/charts';

interface Review { order_number: number; overall: number; comment: string }

/** Relatório final do JEPP: evidência pedagógica para impressão/PDF. */
export default function JeppReportPage() {
  const { eventId, event, ctx } = useAuth();
  const { data, error, refresh } = useLiveData<Summary>(() => rpc<Summary>('report_summary', { p_event_id: eventId }), [eventId], { pollMs: 60000 });
  const { data: reviews } = useLiveData<Review[]>(() => rpc<Review[]>('admin_list_reviews', { p_event_id: eventId }), [eventId], { pollMs: 60000 });
  if (!data) return error ? <ErrorBox error={error} onRetry={refresh} /> : <Spinner />;
  const s = ctx?.settings; const k = data.kpis;
  const rows: [string, string][] = [
    ['Pedidos registrados', String(k.total_orders)], ['Vendas pagas', String(k.paid_orders)], ['Itens vendidos', String(k.items_sold)],
    ['Investimento realizado (compras iniciais)', brl(k.investment_cents)], ['Faturamento confirmado (pagamentos − estornos)', brl(k.net_revenue_cents)],
    ['Custo dos produtos vendidos', brl(k.cogs_cents)], ['Lucro bruto estimado', brl(k.gross_profit_cents)], ['Despesas adicionais', brl(k.expenses_cents)],
    ['Resultado estimado', brl(k.result_cents)], ['Margem de lucro', pct(k.margin_pct)], ['Ticket médio', brl(k.avg_ticket_cents)],
    ['Tempo médio de preparo', minutesFromSeconds(k.avg_prep_seconds)], ['Pedidos cancelados', String(k.by_status?.cancelado ?? 0)],
    ['Avaliação média (1 a 5)', k.reviews.overall ? `${Number(k.reviews.overall).toFixed(2).replace('.', ',')} (${k.reviews.count} avaliações)` : 'sem avaliações'],
  ];
  const comments = (reviews ?? []).filter((r) => r.comment).slice(0, 8);
  const invest = k.investment_cents > 0 ? k.investment_cents : null;
  return (
    <div className="mx-auto max-w-4xl space-y-4 bg-white p-4 sm:p-8 print:p-0">
      <div className="no-print flex justify-end"><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / Salvar PDF</Button></div>
      <header className="flex items-center gap-4 border-b-4 border-primary pb-4">
        <Logo src={s?.logo_url} className="h-20 w-20" />
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">Relatório final — {s?.project_name}</p>
          <h1 className="text-3xl font-black text-dark">{s?.business_name}</h1>
          <p className="font-semibold text-accent">{s?.slogan}</p>
          <p className="text-sm text-gray-600">{s?.school_name} · {s?.class_name}</p>
          <p className="text-sm text-gray-600">Evento: <strong>{event?.name}</strong>{event?.is_demo && ' (DEMONSTRAÇÃO — não é venda real)'} · {dateOnly(event?.event_date)} · Gerado em {dateTime(new Date().toISOString())}</p>
        </div>
      </header>
      <section>
        <h2 className="mb-2 text-xl font-bold text-dark">1. O empreendimento</h2>
        <p className="text-gray-700">{s?.about_text || `A ${s?.business_name} é uma lanchonete digital criada por estudantes do ${s?.class_name}, que usa cardápio por QR Code, pedidos pelo celular, painel de senhas e controle automático de estoque e caixa.`}</p>
      </section>
      <section>
        <h2 className="mb-2 text-xl font-bold text-dark">2. Resultados</h2>
        <table className="w-full text-sm"><tbody>{rows.map(([a, b]) => <tr key={a} className="border-b border-gray-100"><td className="py-1.5">{a}</td><td className="py-1.5 text-right font-bold tabular-nums">{b}</td></tr>)}</tbody></table>
        {invest !== null && <p className="mt-2 text-xs text-gray-500">Investimento é informativo: o custo de cada produto vendido já está em “Custo dos produtos vendidos”.</p>}
      </section>
      <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <ChartCard title="Produtos mais vendidos (unidades)" empty={!data.top_products.length}><HBars data={data.top_products.slice(0, 8)} k="name" v="quantity" /></ChartCard>
        <ChartCard title="Receita × custos × despesas"><HBars data={revCostRows(data)} k="name" v="value" f="money" /></ChartCard>
        <ChartCard title="Faturamento confirmado por horário" empty={!data.by_hour.length}><VBars data={data.by_hour} k="hour" v="revenue_cents" f="money" height={200} /></ChartCard>
        <ChartCard title="Receita por categoria" empty={!data.by_category.length}><HBars data={data.by_category} k="name" v="revenue_cents" f="money" /></ChartCard>
      </section>
      <section>
        <h2 className="mb-2 text-xl font-bold text-dark">3. Avaliação dos consumidores</h2>
        {k.reviews.count === 0 ? <p className="text-gray-500">Nenhuma avaliação registrada.</p> : (
          <>
            <table className="w-full text-sm"><tbody>
              {[['Qualidade do produto', k.reviews.quality], ['Atendimento', k.reviews.service], ['Rapidez', k.reviews.speed], ['Sistema digital', k.reviews.digital], ['Satisfação geral', k.reviews.overall]].map(([a, b]) => (
                <tr key={a as string} className="border-b border-gray-100"><td className="py-1">{a}</td><td className="text-right font-bold">{b ? Number(b).toFixed(2).replace('.', ',') : '—'} / 5</td></tr>))}
            </tbody></table>
            {comments.length > 0 && <ul className="mt-3 space-y-1 text-sm italic text-gray-700">{comments.map((c) => <li key={c.order_number}>“{c.comment}”</li>)}</ul>}
          </>
        )}
      </section>
      <section className="text-sm text-gray-600">
        <h2 className="mb-2 text-xl font-bold text-dark">4. Observações da equipe</h2>
        <div className="h-32 rounded-xl border border-dashed border-gray-300" />
        <p className="mt-6 grid grid-cols-2 gap-8 text-center"><span className="border-t border-gray-400 pt-1">Professor(a) orientador(a)</span><span className="border-t border-gray-400 pt-1">Representante da turma</span></p>
      </section>
    </div>
  );
}
