import { useState } from 'react';
import { ArrowDown, ArrowUp, Archive, ArchiveRestore, Pencil, Plus, Tag } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import { brl, centsToInput, parseBRL } from '../../lib/format';
import { Badge, Button, ErrorBox, Field, Modal, Spinner, Toggle, useToast } from '../../components/ui';
import { ProductImage } from '../../components/common';
import ImageInput from '../../components/ImageInput';
import { CategoryIcon } from '../public/MenuPage';

interface Cat { id: string; name: string; icon: string; sort_order: number; active: boolean }
interface Prod {
  id: string; name: string; description: string; category_id: string | null; image_url: string | null; default_price_cents: number;
  default_cost_cents: number; ingredients: string; allergens: string; is_combo: boolean; combo_description: string; active: boolean; has_sales: boolean;
}
const ICON_OPTIONS = ['sandwich', 'croissant', 'cake-slice', 'cup-soda', 'package', 'badge-percent', 'coffee', 'flame', 'utensils', 'sparkles'];

export default function ProductsPage() {
  const toast = useToast();
  const { data, error, loading, refresh } = useLiveData<{ categories: Cat[]; products: Prod[] }>(() => rpc('admin_list_catalog'), [], { pollMs: 60000 });
  const [editP, setEditP] = useState<Partial<Prod> | null>(null);
  const [editC, setEditC] = useState<Partial<Cat> | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const saveCat = async (c: Partial<Cat>) => {
    try {
      await rpc('admin_save_category', { p_id: c.id ?? null, p_name: c.name ?? '', p_icon: c.icon ?? 'utensils', p_sort: c.sort_order ?? (data?.categories.length ?? 0) + 1, p_active: c.active ?? true });
      toast('Categoria salva'); setEditC(null); void refresh();
    } catch (e) { toast(toApiError(e).message, 'error'); }
  };
  const moveCat = async (idx: number, dir: -1 | 1) => {
    const list = [...(data?.categories ?? [])]; const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    try { await rpc('admin_reorder_categories', { p_ids: list.map((c) => c.id) }); void refresh(); } catch (e) { toast(toApiError(e).message, 'error'); }
  };
  const toggleActive = async (p: Prod) => {
    try { await rpc('admin_save_product', { p: { ...p, active: !p.active } }); toast(p.active ? 'Produto arquivado (histórico preservado)' : 'Produto reativado'); void refresh(); }
    catch (e) { toast(toApiError(e).message, 'error'); }
  };

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error ?? 'Erro'} onRetry={refresh} />;
  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.name ?? 'Sem categoria';
  const products = data.products.filter((p) => showArchived || p.active);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">Produtos e categorias</h1>
        <Button onClick={() => setEditP({ active: true, is_combo: false, default_cost_cents: 0 })} data-testid="new-product"><Plus className="h-4 w-4" /> Novo produto</Button>
      </div>
      <p className="text-sm text-gray-600">Este é o <strong>catálogo geral</strong>. Preço de venda, estoque e destaque de cada evento são definidos em <strong>Estoque</strong> (por evento). Produtos com vendas não são excluídos: use <em>Arquivar</em>.</p>

      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Categorias</h2><Button size="sm" variant="secondary" onClick={() => setEditC({ icon: 'utensils', active: true })}><Tag className="h-4 w-4" /> Nova categoria</Button></div>
        <ul className="divide-y divide-gray-100">
          {data.categories.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 py-2">
              <CategoryIcon name={c.icon} className="h-5 w-5 text-primary" />
              <span className={`flex-1 font-semibold ${c.active ? '' : 'text-gray-400 line-through'}`}>{c.name}</span>
              <Button size="sm" variant="ghost" onClick={() => moveCat(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" onClick={() => moveCat(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" onClick={() => setEditC(c)} aria-label={`Editar ${c.name}`}><Pencil className="h-4 w-4" /></Button>
            </li>
          ))}
          {data.categories.length === 0 && <li className="py-3 text-sm text-gray-500">Nenhuma categoria. Crie, por exemplo: Lanches, Salgados, Doces, Bebidas, Combos.</li>}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">Produtos ({products.length})</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivados</label></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => (
            <article key={p.id} className={`card flex gap-3 p-3 ${p.active ? '' : 'opacity-60'}`} data-testid="catalog-product">
              <ProductImage src={p.image_url} alt={p.name} className="h-20 w-20 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-dark">{p.name} {p.is_combo && <Badge className="bg-accent/20 text-amber-900 ring-accent/40">Combo</Badge>} {!p.active && <Badge className="bg-gray-100 text-gray-600 ring-gray-300">Arquivado</Badge>}</p>
                <p className="text-xs text-gray-500">{catName(p.category_id)}</p>
                <p className="text-sm">Preço sugerido <strong>{brl(p.default_price_cents)}</strong> · custo {brl(p.default_cost_cents)}</p>
                <div className="mt-1 flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setEditP(p)}><Pencil className="h-4 w-4" /> Editar</Button>
                  <Button size="sm" variant="ghost" onClick={() => toggleActive(p)}>{p.active ? <><Archive className="h-4 w-4" /> Arquivar</> : <><ArchiveRestore className="h-4 w-4" /> Reativar</>}</Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {editC && <CategoryModal c={editC} onClose={() => setEditC(null)} onSave={saveCat} />}
      {editP && <ProductModal p={editP} cats={data.categories} onClose={() => setEditP(null)} onSaved={() => { setEditP(null); void refresh(); }} />}
    </div>
  );
}

function CategoryModal({ c, onClose, onSave }: { c: Partial<Cat>; onClose: () => void; onSave: (c: Partial<Cat>) => void }) {
  const [v, setV] = useState(c);
  return (
    <Modal open onClose={onClose} title={c.id ? 'Editar categoria' : 'Nova categoria'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={(v.name ?? '').trim().length < 2} onClick={() => onSave(v)}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Nome"><input className="input" value={v.name ?? ''} maxLength={40} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <div><span className="label">Ícone</span><div className="flex flex-wrap gap-2">{ICON_OPTIONS.map((i) => (
          <button key={i} type="button" onClick={() => setV({ ...v, icon: i })} className={`rounded-xl p-2.5 ring-2 ${v.icon === i ? 'bg-primary/10 ring-primary' : 'ring-gray-200'}`} aria-label={i}><CategoryIcon name={i} className="h-5 w-5" /></button>))}</div></div>
        <Toggle checked={v.active ?? true} onChange={(a) => setV({ ...v, active: a })} label="Categoria ativa" />
      </div>
    </Modal>
  );
}

function ProductModal({ p, cats, onClose, onSaved }: { p: Partial<Prod>; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ ...p, image_url: p.image_url ?? '' });
  const [price, setPrice] = useState(centsToInput(p.default_price_cents));
  const [cost, setCost] = useState(centsToInput(p.default_cost_cents ?? 0));
  const [busy, setBusy] = useState(false);
  const pc = parseBRL(price); const cc = parseBRL(cost || '0');
  const valid = (v.name ?? '').trim().length >= 2 && pc !== null && cc !== null;
  const save = async () => {
    setBusy(true);
    try {
      await rpc('admin_save_product', { p: { ...v, default_price_cents: pc, default_cost_cents: cc } });
      toast('Produto salvo'); onSaved();
    } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open wide onClose={onClose} title={p.id ? 'Editar produto' : 'Novo produto'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!valid} onClick={save} data-testid="save-product">Salvar</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" className="sm:col-span-2"><input className="input" value={v.name ?? ''} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="product-name" /></Field>
        <Field label="Descrição" className="sm:col-span-2"><textarea className="input" rows={2} maxLength={500} value={v.description ?? ''} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        <Field label="Categoria"><select className="input" value={v.category_id ?? ''} onChange={(e) => setV({ ...v, category_id: e.target.value || null })}>
          <option value="">Sem categoria</option>{cats.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Preço sugerido (R$)"><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="product-price" /></Field>
          <Field label="Custo unitário (R$)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        </div>
        <Field label="Ingredientes"><input className="input" maxLength={500} value={v.ingredients ?? ''} onChange={(e) => setV({ ...v, ingredients: e.target.value })} /></Field>
        <Field label="Alergênicos"><input className="input" maxLength={300} placeholder="Ex.: glúten, lactose, ovos" value={v.allergens ?? ''} onChange={(e) => setV({ ...v, allergens: e.target.value })} /></Field>
        <div className="sm:col-span-2"><ImageInput value={v.image_url ?? ''} onChange={(url) => setV({ ...v, image_url: url })} folder="produtos" label="Foto" /></div>
        <div className="sm:col-span-2 space-y-2">
          <Toggle checked={!!v.is_combo} onChange={(x) => setV({ ...v, is_combo: x })} label="É um combo" description="Combo é tratado como produto já montado, com estoque próprio." />
          {v.is_combo && <Field label="O que vem no combo"><input className="input" maxLength={300} value={v.combo_description ?? ''} onChange={(e) => setV({ ...v, combo_description: e.target.value })} /></Field>}
        </div>
        {pc !== null && cc !== null && pc > 0 && <p className="text-sm text-gray-600 sm:col-span-2">Lucro bruto por unidade: <strong>{brl(pc - cc)}</strong> ({Math.round(((pc - cc) / pc) * 100)}%)</p>}
      </div>
    </Modal>
  );
}
