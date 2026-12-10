import { rpc } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import { dateTime } from '../../lib/format';
import { ErrorBox, Spinner } from '../../components/ui';

interface A { id: number; action: string; entity: string; entity_id: string | null; details: Record<string, unknown>; created_at: string; by: string; event_name: string | null }

export default function AuditPage() {
  const { data, error, loading, refresh } = useLiveData<A[]>(() => rpc<A[]>('admin_list_audit', { p_limit: 300 }), [], { pollMs: 30000 });
  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error ?? 'Erro'} onRetry={refresh} />;
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-extrabold text-dark">Histórico de ações</h1>
      <p className="text-sm text-gray-600">Registro das operações importantes (pagamentos, cancelamentos, estoque, permissões, eventos). Não pode ser apagado.</p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[700px] text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="p-2">Quando</th><th className="p-2">Quem</th><th className="p-2">Ação</th><th className="p-2">Evento</th><th className="p-2">Detalhes</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {data.map((a) => (
              <tr key={a.id}><td className="whitespace-nowrap p-2">{dateTime(a.created_at)}</td><td className="p-2">{a.by}</td><td className="p-2 font-mono text-xs">{a.action}</td>
                <td className="p-2">{a.event_name ?? '—'}</td><td className="p-2 text-xs text-gray-600">{Object.entries(a.details ?? {}).filter(([, v]) => v !== null && v !== '').slice(0, 6).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
