import { rpc } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLiveData } from '../../lib/hooks';
import { dateTime, orderNo } from '../../lib/format';
import { EmptyState, ErrorBox, Spinner, Stars, StatCard } from '../../components/ui';
import { Star } from 'lucide-react';

interface R { order_number: number; quality: number; service: number; speed: number; digital: number; overall: number; comment: string; created_at: string }

export default function ReviewsPage() {
  const { eventId } = useAuth();
  const { data, error, refresh } = useLiveData<R[]>(() => rpc<R[]>('admin_list_reviews', { p_event_id: eventId }), [eventId], { pollMs: 30000 });
  if (!data) return error ? <ErrorBox error={error} onRetry={refresh} /> : <Spinner />;
  const avg = (k: keyof R) => (data.length ? (data.reduce((s, r) => s + Number(r[k]), 0) / data.length).toFixed(1).replace('.', ',') : '—');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-dark">Avaliações dos clientes ({data.length})</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Geral" value={avg('overall')} /><StatCard label="Produto" value={avg('quality')} /><StatCard label="Atendimento" value={avg('service')} />
        <StatCard label="Rapidez" value={avg('speed')} /><StatCard label="Sistema digital" value={avg('digital')} />
      </div>
      {data.length === 0 ? <EmptyState icon={<Star className="h-8 w-8" />} title="Nenhuma avaliação ainda">As avaliações aparecem depois que os clientes retiram os pedidos.</EmptyState> : (
        <div className="grid gap-3 md:grid-cols-2">{data.map((r) => (
          <article key={r.order_number} className="card p-4">
            <div className="flex items-center justify-between"><strong>Pedido {orderNo(r.order_number)}</strong><span className="text-xs text-gray-500">{dateTime(r.created_at)}</span></div>
            <Stars value={r.overall} label="Geral" />
            <p className="mt-1 text-xs text-gray-500">Produto {r.quality} · Atendimento {r.service} · Rapidez {r.speed} · Digital {r.digital}</p>
            {r.comment && <p className="mt-2 text-gray-700">“{r.comment}”</p>}
          </article>))}</div>
      )}
    </div>
  );
}
