import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle, CakeSlice, Clock, Coffee, Croissant, CupSoda, Flame, Info, MapPin, Minus, Package, PauseCircle,
  Plus, Receipt, Sandwich, Search, ShoppingBag, Sparkles, Store, Trash2, Utensils, BadgePercent, X,
} from 'lucide-react';
import { rpc } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import { useCart } from '../../lib/useCart';
import { maxFor } from '../../lib/cart';
import { brl, dateOnly } from '../../lib/format';
import type { MenuData, MenuProduct } from '../../lib/types';
import { Badge, Button, EmptyState, ErrorBox, Modal, Spinner, useToast } from '../../components/ui';
import { ConnectionPill, DemoRibbon, Logo, ProductImage, useEventTheme } from '../../components/common';
import { listSavedOrders } from '../../lib/orderHistory';

const ICONS: Record<string, typeof Utensils> = {
  sandwich: Sandwich, croissant: Croissant, 'cake-slice': CakeSlice, 'cup-soda': CupSoda, package: Package,
  'badge-percent': BadgePercent, coffee: Coffee, flame: Flame, utensils: Utensils, sparkles: Sparkles,
};
export const CategoryIcon = ({ name, className = 'h-4 w-4' }: { name: string; className?: string }) => {
  const I = ICONS[name] ?? Utensils;
  return <I className={className} aria-hidden />;
};

export default function MenuPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, loading, refresh, lastUpdate } = useLiveData<MenuData>(
    () => rpc<MenuData>('get_public_menu', { p_slug: slug ?? null }, { retries: 2 }), [slug], { pollMs: 15000 });
  const event = data?.event ?? null;
  useEventTheme(event?.colors);
  const cart = useCart(event?.id, data?.settings.max_items_per_order);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [cartOpen, setCartOpen] = useState(false);
  const [detail, setDetail] = useState<MenuProduct | null>(null);
  const syncedAt = useRef<number | null>(null);

  // sem slug -> redireciona para o link do evento principal
  useEffect(() => {
    if (!slug && event?.slug) navigate(`/e/${event.slug}`, { replace: true });
  }, [slug, event?.slug, navigate]);

  useEffect(() => {
    if (event) document.title = `${data?.settings.business_name ?? 'SmartFood'} — ${event.name}`;
  }, [event, data?.settings.business_name]);

  // revalida o carrinho com estoque/preço atuais
  useEffect(() => {
    if (!data || !event || lastUpdate === syncedAt.current) return;
    syncedAt.current = lastUpdate;
    const changes = cart.sync(data.products);
    changes.forEach((c) => toast(c, 'info'));
  }, [data, event, lastUpdate]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = useMemo(() => {
    const list = data?.products ?? [];
    const q = query.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return list.filter((p) => {
      if (cat === 'featured' && !p.is_featured) return false;
      if (cat === 'promo' && p.promo_price_cents === null) return false;
      if (cat !== 'all' && cat !== 'featured' && cat !== 'promo' && p.category_id !== cat) return false;
      if (!q) return true;
      return `${p.name} ${p.description} ${p.ingredients}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q);
    });
  }, [data, query, cat]);
  const featured = (data?.products ?? []).filter((p) => p.is_featured && p.available);
  const hasPromo = (data?.products ?? []).some((p) => p.promo_price_cents !== null);
  const myOrders = useMemo(() => listSavedOrders().filter((o) => o.eventSlug === event?.slug), [event?.slug]);

  if (loading && !data) return <Spinner label="Carregando cardápio…" />;
  if (!data) return <div className="mx-auto max-w-xl p-4"><ErrorBox error={error ?? 'Não foi possível carregar o cardápio.'} onRetry={refresh} /></div>;
  if (!event) return <NoEvent name={data.settings.business_name} slogan={data.settings.slogan} logo={data.settings.logo_url} notFound={!!slug} />;

  const accepting = event.status === 'aberto';
  const s = data.settings;

  return (
    <div className="min-h-screen pb-32">
      {event.is_demo && <DemoRibbon />}
      <header className="bg-dark text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Logo src={event.logo_url ?? s.logo_url} className="h-12 w-12 bg-white/10" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold leading-tight">{s.business_name}</h1>
            <p className="truncate text-sm text-white/80">{event.slogan || s.slogan}</p>
          </div>
          <Link to="/meus-pedidos" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">
            <Receipt className="h-4 w-4" /> <span className="hidden sm:inline">Meus pedidos</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4">
        <section className="relative -mx-4 overflow-hidden sm:mx-0 sm:mt-4 sm:rounded-3xl">
          {event.banner_url ? (
            <img src={event.banner_url} alt="" className="h-44 w-full object-cover sm:h-56" />
          ) : (
            <div className="h-40 w-full bg-gradient-to-br from-primary via-primary to-dark sm:h-48" />
          )}
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-4 text-white sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">{event.name}</p>
            <p className="text-2xl font-extrabold leading-tight sm:text-3xl">{event.banner_text || 'Peça pelo celular e retire sem fila!'}</p>
          </div>
        </section>

        {!accepting && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-amber-100 p-4 text-amber-950 ring-1 ring-amber-300" role="status">
            <PauseCircle className="mt-0.5 h-6 w-6 shrink-0" />
            <div>
              <p className="font-bold">{event.status === 'pausado' ? 'Pedidos pausados no momento' : 'Este evento não está recebendo pedidos'}</p>
              <p className="text-sm">{event.status === 'pausado' ? 'Voltamos já! Você pode olhar o cardápio enquanto isso.' : 'Obrigado pela visita!'}</p>
            </div>
          </div>
        )}

        <section className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="card flex items-start gap-3 p-4">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="text-sm">
              <p className="font-semibold text-dark">Funcionamento</p>
              <p className="text-gray-600">
                {event.event_date ? dateOnly(event.event_date) : 'Hoje'}
                {event.opens_at && ` · ${event.opens_at.slice(0, 5)}`}{event.closes_at && ` às ${event.closes_at.slice(0, 5)}`}
                {event.location && <><br /><MapPin className="mr-1 inline h-3.5 w-3.5" />{event.location}</>}
              </p>
            </div>
          </div>
          <div className="card flex items-start gap-3 p-4">
            <Store className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="text-sm">
              <p className="font-semibold text-dark">Retirada</p>
              <p className="text-gray-600">{event.pickup_info}</p>
            </div>
          </div>
        </section>

        {myOrders.length > 0 && (
          <Link to={`/pedido/${myOrders[0].code}`} className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-primary/10 p-4 text-dark ring-1 ring-primary/30">
            <span className="flex items-center gap-2 font-semibold"><Receipt className="h-5 w-5 text-primary" /> Acompanhar meu pedido nº {String(myOrders[0].number).padStart(3, '0')}</span>
            <span className="text-sm font-bold text-primary">Abrir →</span>
          </Link>
        )}

        <div className="sticky top-0 z-30 -mx-4 mt-4 bg-cream/95 px-4 pb-2 pt-3 backdrop-blur">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar no cardápio…" aria-label="Buscar produto"
              className="input pl-10 pr-10" type="search" />
            {query && <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" aria-label="Limpar busca"><X className="h-5 w-5" /></button>}
          </label>
          <nav className="mt-2 flex gap-2 overflow-x-auto pb-1" aria-label="Categorias">
            <Chip active={cat === 'all'} onClick={() => setCat('all')}><Utensils className="h-4 w-4" /> Todos</Chip>
            {featured.length > 0 && <Chip active={cat === 'featured'} onClick={() => setCat('featured')}><Sparkles className="h-4 w-4" /> Destaques</Chip>}
            {hasPromo && <Chip active={cat === 'promo'} onClick={() => setCat('promo')}><BadgePercent className="h-4 w-4" /> Promoções</Chip>}
            {data.categories.map((c) => (
              <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}><CategoryIcon name={c.icon} /> {c.name}</Chip>
            ))}
          </nav>
        </div>

        {cat === 'all' && !query && featured.length > 0 && (
          <section className="mt-2" aria-label="Destaques">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-dark"><Sparkles className="h-5 w-5 text-accent" /> Destaques</h2>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
              {featured.map((p) => (
                <button key={p.id} onClick={() => setDetail(p)} className="card w-60 shrink-0 snap-start overflow-hidden text-left">
                  <ProductImage src={p.image_url} alt={p.name} className="h-28 w-full" />
                  <div className="p-3">
                    <p className="truncate font-bold text-dark">{p.name}</p>
                    <Price p={p} />
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="mt-3" aria-label="Produtos">
          {products.length === 0 ? (
            <EmptyState icon={<Search className="h-8 w-8" />} title="Nenhum produto encontrado">Tente outra palavra ou escolha outra categoria.</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((p) => (
                <ProductCard key={p.id} p={p} qty={cart.qtyOf(p.id)} disabled={!accepting}
                  onAdd={() => cart.add(p)} onSet={(q) => cart.set(p.id, q)} onOpen={() => setDetail(p)} />
              ))}
            </div>
          )}
        </section>

        <footer className="mt-10 text-center text-xs text-gray-500">
          <p>{s.project_name} · {s.school_name}</p>
          <p className="mt-1"><Link to={`/sobre/${event.slug}`} className="underline">Sobre a {s.business_name}</Link> · <Link to="/login" className="underline">Área da equipe</Link></p>
          <div className="mt-2"><ConnectionPill error={error} lastUpdate={lastUpdate} /></div>
        </footer>
      </main>

      {cart.totals.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 no-print" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <button onClick={() => setCartOpen(true)} data-testid="open-cart"
            className="animate-pop mx-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl bg-primary px-5 py-4 text-white shadow-xl">
            <span className="flex items-center gap-2 font-bold"><ShoppingBag className="h-6 w-6" />
              <span className="rounded-full bg-white px-2 py-0.5 text-sm text-primary" data-testid="cart-count">{cart.totals.count}</span> Ver carrinho</span>
            <span className="text-lg font-extrabold tabular-nums" data-testid="cart-total">{brl(cart.totals.total)}</span>
          </button>
        </div>
      )}

      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Seu carrinho"
        footer={cart.items.length > 0 ? <>
          <Button variant="ghost" onClick={() => { cart.clear(); setCartOpen(false); }}><Trash2 className="h-4 w-4" /> Limpar carrinho</Button>
          <Button size="lg" disabled={!accepting} onClick={() => navigate(`/e/${event.slug}/finalizar`)} data-testid="go-checkout">Finalizar pedido</Button>
        </> : undefined}>
        <CartList cart={cart} products={data.products} />
        {!accepting && cart.items.length > 0 && <p className="mt-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900">Os pedidos estão pausados. Seu carrinho fica salvo.</p>}
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ''}>
        {detail && <ProductDetail p={detail} qty={cart.qtyOf(detail.id)} disabled={!accepting} onAdd={() => cart.add(detail)} onSet={(q) => cart.set(detail.id, q)} />}
      </Modal>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${active ? 'bg-dark text-white shadow' : 'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50'}`}>
      {children}
    </button>
  );
}

function Price({ p }: { p: MenuProduct }) {
  return p.promo_price_cents !== null ? (
    <p className="flex items-baseline gap-2"><span className="text-lg font-extrabold text-primary">{brl(p.promo_price_cents)}</span><span className="text-sm text-gray-400 line-through">{brl(p.price_cents)}</span></p>
  ) : <p className="text-lg font-extrabold text-primary">{brl(p.price_cents)}</p>;
}

function Stepper({ qty, max, onSet, name }: { qty: number; max: number; onSet: (q: number) => void; name: string }) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-primary/10 p-1">
      <button onClick={() => onSet(qty - 1)} className="grid h-9 w-9 place-items-center rounded-lg bg-white text-primary shadow-sm" aria-label={`Diminuir ${name}`}><Minus className="h-4 w-4" /></button>
      <span className="w-8 text-center font-bold tabular-nums" aria-live="polite">{qty}</span>
      <button onClick={() => onSet(qty + 1)} disabled={qty >= max} className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-white shadow-sm disabled:opacity-40" aria-label={`Aumentar ${name}`}><Plus className="h-4 w-4" /></button>
    </div>
  );
}

function ProductCard({ p, qty, disabled, onAdd, onSet, onOpen }: { p: MenuProduct; qty: number; disabled: boolean; onAdd: () => void; onSet: (q: number) => void; onOpen: () => void }) {
  const max = maxFor(p);
  const soldOut = !p.available;
  return (
    <article className={`card flex gap-3 overflow-hidden p-3 ${soldOut ? 'opacity-70' : ''}`} data-testid="product-card" data-product={p.name}>
      <button onClick={onOpen} className="relative shrink-0" aria-label={`Ver detalhes de ${p.name}`}>
        <ProductImage src={p.image_url} alt={p.name} className={`h-28 w-28 rounded-xl ${soldOut ? 'grayscale' : ''}`} />
        {soldOut && <span className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">ESGOTADO</span>}
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1">
          <h3 className="font-bold leading-tight text-dark">{p.name}</h3>
          {p.is_combo && <Badge className="bg-accent/20 text-amber-900 ring-accent/40">Combo</Badge>}
          {p.promo_price_cents !== null && <Badge className="bg-red-50 text-red-700 ring-red-200">Promoção</Badge>}
        </div>
        <p className="mt-0.5 line-clamp-2 text-sm text-gray-600">{p.description}</p>
        {p.low_stock && !soldOut && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertCircle className="h-3.5 w-3.5" /> Últimas unidades</p>}
        {(p.ingredients || p.allergens) && (
          <button onClick={onOpen} className="mt-1 flex w-fit items-center gap-1 text-xs font-semibold text-gray-500 underline"><Info className="h-3.5 w-3.5" /> Ingredientes e alergênicos</button>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <Price p={p} />
          {soldOut ? (
            <span className="text-sm font-bold text-red-600">Indisponível</span>
          ) : qty > 0 ? (
            <Stepper qty={qty} max={max} onSet={onSet} name={p.name} />
          ) : (
            <Button size="sm" onClick={onAdd} disabled={disabled} aria-label={`Adicionar ${p.name}`}><Plus className="h-4 w-4" /> Adicionar</Button>
          )}
        </div>
      </div>
    </article>
  );
}

function ProductDetail({ p, qty, disabled, onAdd, onSet }: { p: MenuProduct; qty: number; disabled: boolean; onAdd: () => void; onSet: (q: number) => void }) {
  return (
    <div>
      <ProductImage src={p.image_url} alt={p.name} className="h-52 w-full rounded-2xl" />
      <p className="mt-3 text-gray-700">{p.description}</p>
      {p.is_combo && p.combo_description && <p className="mt-2 text-sm font-semibold text-dark">{p.combo_description}</p>}
      {p.ingredients && <p className="mt-3 text-sm"><strong>Ingredientes:</strong> {p.ingredients}</p>}
      {p.allergens && <p className="mt-1 text-sm text-red-700"><strong>Alergênicos:</strong> {p.allergens}</p>}
      {!p.ingredients && !p.allergens && <p className="mt-3 text-sm text-gray-500">Ingredientes não informados. Pergunte à equipe se tiver alergia.</p>}
      <div className="mt-4 flex items-center justify-between">
        <Price p={p} />
        {!p.available ? <span className="font-bold text-red-600">Esgotado</span> : qty > 0 ? <Stepper qty={qty} max={maxFor(p)} onSet={onSet} name={p.name} /> :
          <Button onClick={onAdd} disabled={disabled}><Plus className="h-4 w-4" /> Adicionar</Button>}
      </div>
    </div>
  );
}

export function CartList({ cart, products, readOnly }: { cart: ReturnType<typeof useCart>; products: MenuProduct[]; readOnly?: boolean }) {
  if (cart.items.length === 0) return <EmptyState icon={<ShoppingBag className="h-8 w-8" />} title="Carrinho vazio">Escolha seus produtos no cardápio.</EmptyState>;
  const t = cart.totals;
  return (
    <div>
      <ul className="divide-y divide-gray-100" data-testid="cart-list">
        {cart.items.map((i) => {
          const p = products.find((x) => x.id === i.id);
          return (
            <li key={i.id} className="flex items-center gap-3 py-3">
              <ProductImage src={i.image_url} alt={i.name} className="h-14 w-14 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-dark">{i.name}</p>
                <p className="text-sm text-gray-500">{brl(i.unit_cents)} cada{i.unit_cents < i.original_cents && <span className="ml-1 text-gray-400 line-through">{brl(i.original_cents)}</span>}</p>
                {!readOnly && <p className="text-sm font-bold text-dark tabular-nums">{brl(i.unit_cents * i.qty)}</p>}
              </div>
              {readOnly ? <span className="font-semibold tabular-nums">{i.qty}× {brl(i.unit_cents * i.qty)}</span> : (
                <div className="flex items-center gap-1">
                  <Stepper qty={i.qty} max={p ? maxFor(p) : i.max} onSet={(q) => cart.set(i.id, q)} name={i.name} />
                  <button onClick={() => cart.remove(i.id)} className="grid h-9 w-9 place-items-center rounded-lg text-red-600 hover:bg-red-50" aria-label={`Remover ${i.name}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <dl className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm">
        <div className="flex justify-between"><dt className="text-gray-600">Subtotal</dt><dd className="tabular-nums">{brl(t.subtotal)}</dd></div>
        {t.discount > 0 && <div className="flex justify-between text-green-700"><dt>Descontos</dt><dd className="tabular-nums">− {brl(t.discount)}</dd></div>}
        <div className="flex justify-between text-lg font-extrabold text-dark"><dt>Total</dt><dd className="tabular-nums" data-testid="cart-sheet-total">{brl(t.total)}</dd></div>
      </dl>
      <p className="mt-2 text-xs text-gray-500">O valor final é conferido pelo sistema ao enviar o pedido.</p>
    </div>
  );
}

function NoEvent({ name, slogan, logo, notFound }: { name: string; slogan: string; logo: string | null; notFound: boolean }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center p-6 text-center">
      <Logo src={logo} className="h-24 w-24" />
      <h1 className="mt-4 text-3xl font-extrabold text-dark">{name}</h1>
      <p className="text-accent font-semibold">{slogan}</p>
      <p className="mt-6 text-gray-700">{notFound ? 'Evento não encontrado. Confira o link ou o QR Code.' : 'Nenhum evento aberto no momento. Volte mais tarde!'}</p>
      <div className="mt-6 flex gap-2">
        <Link to="/meus-pedidos"><Button variant="secondary">Meus pedidos</Button></Link>
        <Link to="/login"><Button variant="ghost">Área da equipe</Button></Link>
      </div>
    </div>
  );
}
