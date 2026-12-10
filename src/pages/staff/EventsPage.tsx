import { useState } from 'react';
import { Copy, Flag, Pause, Pencil, Play, Plus, Power, RotateCcw, Sparkles, Star, Archive } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dateOnly, slugify } from '../../lib/format';
import { EVENT_STATUS_LABEL } from '../../lib/status';
import type { EventStatus, StaffEvent } from '../../lib/types';
import { Badge, Button, Field, Modal, Spinner, Toggle, useConfirm, useToast } from '../../components/ui';
import ImageInput from '../../components/ImageInput';

interface FullEvent {
  id?: string; name: string; slug: string; slogan: string | null; description: string; location: string; event_date: string | null;
  opens_at: string | null; closes_at: string | null; logo_url: string | null; banner_url: string | null; banner_text: string; pickup_info: string;
  color_primary: string; color_dark: string; color_accent: string; color_background: string; board_bg: string; board_fg: string;
  reservation_expiry_minutes: number | null; allow_cash: boolean; allow_pix: boolean; is_demo?: boolean;
}
const EMPTY: FullEvent = {
  name: '', slug: '', slogan: 'Tecnologia que dá gosto!', description: '', location: '', event_date: null, opens_at: null, closes_at: null,
  logo_url: null, banner_url: null, banner_text: 'Peça pelo celular e retire sem fila!', pickup_info: '', color_primary: '#16A34A', color_dark: '#163D32',
  color_accent: '#F59E0B', color_background: '#FFF8ED', board_bg: '#0B1F19', board_fg: '#FFFFFF', reservation_expiry_minutes: null, allow_cash: true, allow_pix: true,
};
const STATUS_STYLE: Record<EventStatus, string> = {
  rascunho: 'bg-gray-100 text-gray-700 ring-gray-300', aberto: 'bg-green-100 text-green-800 ring-green-300',
  pausado: 'bg-amber-100 text-amber-900 ring-amber-300', encerrado: 'bg-slate-200 text-slate-700 ring-slate-300',
};

export default function EventsPage() {
  const { ctx, reload, setEventId } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<FullEvent | null>(null);
  const [dup, setDup] = useState<StaffEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const events = ctx?.events ?? [];
  const activeId = ctx?.settings?.active_event_id;

  const openEdit = async (e: StaffEvent) => {
    try { setEdit(await rpc<FullEvent>('admin_get_event', { p_event_id: e.id })); } catch (x) { toast(toApiError(x).message, 'error'); }
  };
  const setStatus = async (e: StaffEvent, to: EventStatus) => {
    const msgs: Partial<Record<EventStatus, string>> = {
      aberto: 'Clientes poderão fazer pedidos pelo QR Code.',
      pausado: 'Novos pedidos online ficam bloqueados. O balcão e os pedidos em andamento continuam funcionando.',
      encerrado: 'O evento para de receber pedidos e fica só para consulta. Todos os dados são preservados. Confira antes se não há pedidos pendentes e se o caixa foi fechado.',
    };
    const r = await confirm({ title: `${to === 'aberto' ? 'Abrir' : to === 'pausado' ? 'Pausar' : to === 'encerrado' ? 'Encerrar' : 'Alterar'} "${e.name}"?`, message: msgs[to], danger: to === 'encerrado' });
    if (!r.ok) return;
    try {
      const res = await rpc<{ pending_unpaid: number; in_progress: number }>('admin_set_event_status', { p_event_id: e.id, p_status: to });
      toast(`Evento ${EVENT_STATUS_LABEL[to].toLowerCase()}`);
      if (to === 'encerrado' && (res.pending_unpaid > 0 || res.in_progress > 0)) toast(`Atenção: ${res.pending_unpaid} pedido(s) aguardando pagamento e ${res.in_progress} em andamento.`, 'info');
      await reload();
    } catch (x) { toast(toApiError(x).message, 'error'); }
  };
  const demo = async () => {
    setBusy(true);
    try { const id = await rpc<string>('admin_create_demo'); toast('Demonstração criada com 8 produtos'); await reload(); setEventId(id); } catch (x) { toast(toApiError(x).message, 'error'); } finally { setBusy(false); }
  };
  const archiveDemo = async () => {
    const r = await confirm({ title: 'Encerrar dados de demonstração?', message: 'Todos os eventos marcados como DEMO serão encerrados e saem do link principal. Os produtos do catálogo continuam disponíveis para o evento real.' });
    if (!r.ok) return;
    try { const n = await rpc<number>('admin_archive_demo'); toast(`${n} evento(s) de demonstração encerrado(s)`); await reload(); } catch (x) { toast(toApiError(x).message, 'error'); }
  };
  const makeMain = async (e: StaffEvent) => {
    try { await rpc('admin_set_active_event', { p_event_id: e.id }); toast('Agora é o evento principal (link e QR Code padrão)'); await reload(); } catch (x) { toast(toApiError(x).message, 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Eventos</h1>
        {events.some((e) => e.is_demo && e.status !== 'encerrado') && <Button variant="ghost" onClick={archiveDemo}><Archive className="h-4 w-4" /> Encerrar demonstração</Button>}
        {!events.some((e) => e.slug === 'demonstracao') && <Button variant="secondary" loading={busy} onClick={demo}><Sparkles className="h-4 w-4" /> Criar demonstração</Button>}
        <Button onClick={() => setEdit({ ...EMPTY })} data-testid="new-event"><Plus className="h-4 w-4" /> Novo evento</Button>
      </div>
      <p className="text-sm text-gray-600">Cada evento tem estoque, preços, numeração de pedidos, caixa e relatórios próprios. O <strong>evento principal</strong> é o que abre no link sem endereço específico.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {events.map((e) => (
          <article key={e.id} className="card p-4" data-testid="event-card" data-slug={e.slug}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-dark">{e.name} {e.is_demo && <Badge className="bg-accent text-dark ring-accent">DEMO</Badge>}</h2>
                <p className="text-sm text-gray-500">/{e.slug} · {dateOnly(e.event_date)}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge className={STATUS_STYLE[e.status]}>{EVENT_STATUS_LABEL[e.status]}</Badge>
                {activeId === e.id && <Badge className="bg-primary/10 text-primary ring-primary/30"><Star className="h-3 w-3" /> Principal</Badge>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(e.status === 'rascunho' || e.status === 'pausado') && <Button size="sm" onClick={() => setStatus(e, 'aberto')} data-testid="open-event"><Play className="h-4 w-4" /> {e.status === 'pausado' ? 'Retomar pedidos' : 'Abrir pedidos'}</Button>}
              {e.status === 'aberto' && <Button size="sm" variant="accent" onClick={() => setStatus(e, 'pausado')}><Pause className="h-4 w-4" /> Pausar</Button>}
              {e.status !== 'encerrado' && <Button size="sm" variant="secondary" onClick={() => setStatus(e, 'encerrado')} data-testid="close-event"><Power className="h-4 w-4" /> Encerrar</Button>}
              {e.status === 'encerrado' && <Button size="sm" variant="ghost" onClick={() => setStatus(e, 'pausado')}><RotateCcw className="h-4 w-4" /> Reabrir (pausado)</Button>}
              <Button size="sm" variant="secondary" onClick={() => openEdit(e)}><Pencil className="h-4 w-4" /> Editar</Button>
              <Button size="sm" variant="ghost" onClick={() => setDup(e)}><Copy className="h-4 w-4" /> Duplicar</Button>
              {activeId !== e.id && e.status !== 'encerrado' && <Button size="sm" variant="ghost" onClick={() => makeMain(e)}><Flag className="h-4 w-4" /> Tornar principal</Button>}
              <Button size="sm" variant="ghost" onClick={() => setEventId(e.id)}>Selecionar</Button>
            </div>
          </article>
        ))}
        {events.length === 0 && <p className="text-gray-500">Nenhum evento ainda. Crie um evento novo ou uma demonstração para treinar.</p>}
      </div>
      {edit && <EventModal ev={edit} onClose={() => setEdit(null)} onSaved={async (id) => { setEdit(null); await reload(); setEventId(id); }} />}
      {dup && <DuplicateModal src={dup} onClose={() => setDup(null)} onDone={async (id) => { setDup(null); await reload(); setEventId(id); }} />}
    </div>
  );
}

function EventModal({ ev, onClose, onSaved }: { ev: FullEvent; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const [v, setV] = useState<FullEvent>({ ...ev });
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(!!ev.id);
  const set = <K extends keyof FullEvent>(k: K, val: FullEvent[K]) => setV((x) => ({ ...x, [k]: val, ...(k === 'name' && !slugTouched ? { slug: slugify(String(val)) } : {}) }));
  const save = async () => {
    setBusy(true);
    try { const id = await rpc<string>('admin_save_event', { p: v }); toast('Evento salvo'); onSaved(id); } catch (x) { toast(toApiError(x).message, 'error'); } finally { setBusy(false); }
  };
  const colors: [keyof FullEvent, string][] = [['color_primary', 'Principal'], ['color_dark', 'Escura'], ['color_accent', 'Destaque'], ['color_background', 'Fundo'], ['board_bg', 'Painel: fundo'], ['board_fg', 'Painel: texto']];
  return (
    <Modal open wide onClose={onClose} title={ev.id ? 'Editar evento' : 'Novo evento'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={v.name.trim().length < 2 || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(v.slug)} onClick={save} data-testid="save-event">Salvar</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome do evento"><input className="input" value={v.name} maxLength={100} onChange={(e) => set('name', e.target.value)} data-testid="event-name" /></Field>
        <Field label="Endereço (slug)" hint={`Link: /e/${v.slug || '...'}`}><input className="input" value={v.slug} maxLength={60} onChange={(e) => { setSlugTouched(true); set('slug', slugify(e.target.value)); }} data-testid="event-slug" /></Field>
        <Field label="Slogan"><input className="input" value={v.slogan ?? ''} maxLength={120} onChange={(e) => set('slogan', e.target.value)} /></Field>
        <Field label="Local"><input className="input" value={v.location} maxLength={200} onChange={(e) => set('location', e.target.value)} /></Field>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <Field label="Data"><input className="input" type="date" value={v.event_date ?? ''} onChange={(e) => set('event_date', e.target.value || null)} /></Field>
          <Field label="Abre às"><input className="input" type="time" value={v.opens_at?.slice(0, 5) ?? ''} onChange={(e) => set('opens_at', e.target.value || null)} /></Field>
          <Field label="Fecha às"><input className="input" type="time" value={v.closes_at?.slice(0, 5) ?? ''} onChange={(e) => set('closes_at', e.target.value || null)} /></Field>
        </div>
        <Field label="Descrição" className="sm:col-span-2"><textarea className="input" rows={2} maxLength={1000} value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Texto do banner"><input className="input" value={v.banner_text} maxLength={200} onChange={(e) => set('banner_text', e.target.value)} /></Field>
        <Field label="Informação de retirada"><input className="input" value={v.pickup_info} maxLength={500} onChange={(e) => set('pickup_info', e.target.value)} /></Field>
        <ImageInput value={v.logo_url ?? ''} onChange={(x) => set('logo_url', x || null)} folder="logos" label="Logotipo do evento (opcional)" />
        <ImageInput value={v.banner_url ?? ''} onChange={(x) => set('banner_url', x || null)} folder="banners" label="Banner (opcional)" />
        <div className="sm:col-span-2">
          <span className="label">Cores</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {colors.map(([k, l]) => (
              <label key={k} className="flex flex-col items-center gap-1 text-xs"><input type="color" className="h-10 w-full cursor-pointer rounded-lg" value={String(v[k])} onChange={(e) => set(k, e.target.value as never)} />{l}</label>
            ))}
          </div>
        </div>
        <Field label="Expirar reservas não pagas após (min)" hint="Vazio = não expira (a equipe cancela manualmente). Sugestão: 20."><input className="input" type="number" min={5} max={240} value={v.reservation_expiry_minutes ?? ''} onChange={(e) => set('reservation_expiry_minutes', e.target.value ? Number(e.target.value) : null)} /></Field>
        <div className="space-y-2">
          <Toggle checked={v.allow_pix} onChange={(x) => set('allow_pix', x)} label="Aceitar Pix" />
          <Toggle checked={v.allow_cash} onChange={(x) => set('allow_cash', x)} label="Aceitar dinheiro" />
          {!ev.id && <Toggle checked={!!v.is_demo} onChange={(x) => set('is_demo', x)} label="Evento de demonstração" description="Marca o evento como treino." />}
        </div>
      </div>
    </Modal>
  );
}

function DuplicateModal({ src, onClose, onDone }: { src: StaffEvent; onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState(`${src.name} (cópia)`.replace('Demonstração SmartFood (cópia)', 'Feira JEPP'));
  const [slug, setSlug] = useState(slugify(name));
  const [copyStock, setCopyStock] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const id = await rpc<string>('admin_duplicate_event', { p_source: src.id, p_name: name, p_slug: slug, p_copy_stock: copyStock, p_is_demo: false }); toast('Evento criado a partir da cópia (rascunho)'); onDone(id); }
    catch (x) { toast(toApiError(x).message, 'error'); } finally { setBusy(false); }
  };
  if (!src) return <Spinner />;
  return (
    <Modal open onClose={onClose} title={`Duplicar "${src.name}"`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={go} data-testid="confirm-duplicate">Criar cópia</Button></>}>
      <p className="mb-3 text-sm text-gray-600">Copia cores, textos, produtos, preços e custos. Pedidos, caixa e relatórios <strong>não</strong> são copiados. A cópia nasce como evento real (não demonstração), em rascunho.</p>
      <div className="space-y-3">
        <Field label="Nome"><input className="input" value={name} onChange={(e) => { setName(e.target.value); setSlug(slugify(e.target.value)); }} data-testid="dup-name" /></Field>
        <Field label="Endereço (slug)"><input className="input" value={slug} onChange={(e) => setSlug(slugify(e.target.value))} /></Field>
        <Toggle checked={copyStock} onChange={setCopyStock} label="Copiar estoque inicial" description="Se desligado, todos os produtos começam com estoque 0." />
      </div>
    </Modal>
  );
}
