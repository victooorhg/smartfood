import { useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { toCsv, downloadText } from '../../lib/csv';
import { dateTime } from '../../lib/format';
import { Button, Spinner, useToast } from '../../components/ui';
import { toIso } from '../../components/ReportFilters';

const KINDS: { k: string; label: string; admin?: boolean }[] = [
  { k: 'vendas', label: 'Vendas (pedidos)' }, { k: 'produtos', label: 'Produtos vendidos, receita e custos' },
  { k: 'pagamentos', label: 'Pagamentos e estornos' }, { k: 'despesas', label: 'Despesas' }, { k: 'caixa', label: 'Abertura e fechamento de caixa' },
  { k: 'avaliacoes', label: 'Avaliações' }, { k: 'atendimento', label: 'Desempenho do atendimento (tempos)' },
  { k: 'estoque', label: 'Estoque', admin: true }, { k: 'movimentacoes', label: 'Movimentações de estoque', admin: true },
];

export default function ReportsPage() {
  const { eventId, event, ctx, can } = useAuth();
  const toast = useToast();
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [view, setView] = useState<{ kind: string; label: string; rows: Record<string, unknown>[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const s = ctx?.settings;
  const period = from || to ? `${from ? dateTime(toIso(from)) : 'início'} a ${to ? dateTime(toIso(to)) : 'agora'}` : 'evento completo';
  const header = [`${s?.business_name ?? 'SmartFood'} — ${s?.school_name ?? ''}`, `${s?.project_name ?? ''} · Evento: ${event?.name ?? ''}${event?.is_demo ? ' (DEMONSTRAÇÃO)' : ''}`, `Período: ${period} · Gerado em ${dateTime(new Date().toISOString())}`, ''];

  const load = async (k: string) => rpc<Record<string, unknown>[]>('report_rows', { p_event_id: eventId, p_kind: k, p_from: toIso(from), p_to: toIso(to) });
  const csv = async (k: string, label: string) => {
    setBusy(k);
    try {
      const rows = await load(k);
      if (!rows.length) { toast('Sem dados para este relatório no período.', 'info'); return; }
      downloadText(`smartfood-${event?.slug}-${k}.csv`, toCsv(rows, [...header.slice(0, 3), label, '']));
    } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(null); }
  };
  const show = async (k: string, label: string) => {
    setBusy(k);
    try { setView({ kind: k, label, rows: await load(k) }); } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <h1 className="text-2xl font-extrabold text-dark">Relatórios</h1>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm"><span className="label">De</span><input type="datetime-local" className="input py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="text-sm"><span className="label">Até</span><input type="datetime-local" className="input py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <Link to="/equipe/relatorio-jepp"><Button variant="accent"><FileText className="h-4 w-4" /> Relatório final do JEPP</Button></Link>
        </div>
        <div className="card divide-y divide-gray-100">
          {KINDS.filter((x) => !x.admin || can('admin')).map((x) => (
            <div key={x.k} className="flex flex-wrap items-center gap-2 p-3">
              <span className="flex-1 font-semibold">{x.label}</span>
              <Button size="sm" variant="secondary" loading={busy === x.k} onClick={() => csv(x.k, x.label)} data-testid={`csv-${x.k}`}><Download className="h-4 w-4" /> CSV (Excel)</Button>
              <Button size="sm" variant="ghost" onClick={() => show(x.k, x.label)}><Printer className="h-4 w-4" /> Ver / PDF</Button>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500">O CSV abre direto no Excel (separador “;”). Para PDF, clique em “Ver / PDF” e depois em Imprimir → “Salvar como PDF”.</p>
      </div>
      {busy && !view && <Spinner />}
      {view && (
        <section className="card p-4 print:shadow-none print:ring-0">
          <div className="no-print mb-3 flex gap-2"><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir / Salvar PDF</Button><Button variant="ghost" onClick={() => setView(null)}>Fechar</Button></div>
          {header.slice(0, 3).map((h) => <p key={h} className="text-sm text-gray-700">{h}</p>)}
          <h2 className="mt-2 text-xl font-bold">{view.label}</h2>
          {view.rows.length === 0 ? <p className="mt-2 text-gray-500">Sem dados.</p> : (
            <div className="mt-2 overflow-x-auto"><table className="w-full text-xs">
              <thead><tr>{Object.keys(view.rows[0]).map((c) => <th key={c} className="border-b p-1 text-left">{c}</th>)}</tr></thead>
              <tbody>{view.rows.map((r, i) => <tr key={i} className="border-b border-gray-100">{Object.values(r).map((v, j) => <td key={j} className="p-1">{typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(2).replace('.', ',') : String(v ?? '')}</td>)}</tr>)}</tbody>
            </table></div>
          )}
        </section>
      )}
    </div>
  );
}
