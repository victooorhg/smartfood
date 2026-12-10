import { ALL_STATUSES, STATUS_SHORT } from '../lib/status';

export interface Filters { from: string; to: string; category: string; status: string }
export const NO_FILTERS: Filters = { from: '', to: '', category: '', status: '' };

export function ReportFilters({ v, onChange, categories }: { v: Filters; onChange: (f: Filters) => void; categories: { id: string; name: string }[] }) {
  return (
    <div className="flex flex-wrap items-end gap-2 no-print" role="group" aria-label="Filtros">
      <label className="text-sm"><span className="label">De</span><input type="datetime-local" className="input py-1.5" value={v.from} onChange={(e) => onChange({ ...v, from: e.target.value })} /></label>
      <label className="text-sm"><span className="label">Até</span><input type="datetime-local" className="input py-1.5" value={v.to} onChange={(e) => onChange({ ...v, to: e.target.value })} /></label>
      <label className="text-sm"><span className="label">Categoria</span><select className="input py-1.5" value={v.category} onChange={(e) => onChange({ ...v, category: e.target.value })}>
        <option value="">Todas</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="text-sm"><span className="label">Status</span><select className="input py-1.5" value={v.status} onChange={(e) => onChange({ ...v, status: e.target.value })}>
        <option value="">Todos</option>{ALL_STATUSES.map((s) => <option key={s} value={s}>{STATUS_SHORT[s]}</option>)}</select></label>
      {(v.from || v.to || v.category || v.status) && <button className="pb-2 text-sm font-semibold text-primary underline" onClick={() => onChange(NO_FILTERS)}>Limpar filtros</button>}
    </div>
  );
}

/** datetime-local (horário de Fortaleza, UTC-3) -> ISO */
export const toIso = (s: string) => (s ? new Date(`${s}:00-03:00`).toISOString() : null);
export const filterArgs = (eventId: string | null, f: Filters) => ({
  p_event_id: eventId, p_from: toIso(f.from), p_to: toIso(f.to), p_category_id: f.category || null, p_status: f.status || null,
});
