import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  BarChart3, Boxes, CalendarDays, ChefHat, ClipboardList, FileText, History, LayoutDashboard, LogOut, Menu, QrCode,
  Settings, ShieldAlert, ShoppingCart, Star, Store, Tv, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { EVENT_STATUS_LABEL, ROLE_LABEL } from '../../lib/status';
import type { Role } from '../../lib/types';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { Logo, useEventTheme } from '../../components/common';

const Dashboard = lazy(() => import('./DashboardPage'));
const OrdersBoard = lazy(() => import('./OrdersPage'));
const PrepPage = lazy(() => import('./PrepPage'));
const CounterPage = lazy(() => import('./CounterPage'));
const StockPage = lazy(() => import('./StockPage'));
const ProductsPage = lazy(() => import('./ProductsPage'));
const EventsPage = lazy(() => import('./EventsPage'));
const FinancePage = lazy(() => import('./FinancePage'));
const ReportsPage = lazy(() => import('./ReportsPage'));
const JeppReportPage = lazy(() => import('./JeppReportPage'));
const ReviewsPage = lazy(() => import('./ReviewsPage'));
const QrPage = lazy(() => import('./QrPage'));
const UsersPage = lazy(() => import('./UsersPage'));
const SettingsPage = lazy(() => import('./SettingsPage'));
const AuditPage = lazy(() => import('./AuditPage'));

interface NavItem { to: string; label: string; icon: typeof Store; roles: Role[]; el: ReactNode; needsEvent?: boolean }
const NAV: NavItem[] = [
  { to: 'painel', label: 'Painel', icon: LayoutDashboard, roles: ['financeiro'], el: <Dashboard />, needsEvent: true },
  { to: 'pedidos', label: 'Pedidos', icon: ClipboardList, roles: ['financeiro', 'atendimento', 'preparacao'], el: <OrdersBoard />, needsEvent: true },
  { to: 'preparo', label: 'Preparação', icon: ChefHat, roles: ['preparacao'], el: <PrepPage />, needsEvent: true },
  { to: 'balcao', label: 'Venda no balcão', icon: ShoppingCart, roles: ['atendimento', 'financeiro'], el: <CounterPage />, needsEvent: true },
  { to: 'financeiro', label: 'Financeiro e caixa', icon: Wallet, roles: ['financeiro'], el: <FinancePage />, needsEvent: true },
  { to: 'estoque', label: 'Estoque', icon: Boxes, roles: ['admin'], el: <StockPage />, needsEvent: true },
  { to: 'produtos', label: 'Produtos e categorias', icon: Store, roles: ['admin'], el: <ProductsPage /> },
  { to: 'eventos', label: 'Eventos', icon: CalendarDays, roles: ['admin'], el: <EventsPage /> },
  { to: 'relatorios', label: 'Relatórios', icon: BarChart3, roles: ['financeiro'], el: <ReportsPage />, needsEvent: true },
  { to: 'relatorio-jepp', label: 'Relatório JEPP', icon: FileText, roles: ['financeiro'], el: <JeppReportPage />, needsEvent: true },
  { to: 'avaliacoes', label: 'Avaliações', icon: Star, roles: ['financeiro'], el: <ReviewsPage />, needsEvent: true },
  { to: 'qrcodes', label: 'QR Codes e cartaz', icon: QrCode, roles: ['admin'], el: <QrPage />, needsEvent: true },
  { to: 'usuarios', label: 'Usuários', icon: Users, roles: ['admin'], el: <UsersPage /> },
  { to: 'configuracoes', label: 'Configurações', icon: Settings, roles: ['admin'], el: <SettingsPage /> },
  { to: 'auditoria', label: 'Histórico de ações', icon: History, roles: ['admin'], el: <AuditPage /> },
];

export default function StaffRoutes() {
  const { session, ctx, loading, error, reload, signOut, can, event, eventId, setEventId } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEventTheme(event ? { primary: event.color_primary, dark: event.color_dark, accent: event.color_accent, background: event.color_background } : null);

  if (loading) return <Spinner label="Verificando acesso…" />;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!ctx) return <div className="mx-auto max-w-lg p-6"><ErrorBox error={error ?? 'Falha ao carregar.'} onRetry={reload} /><Button className="mt-3" variant="secondary" onClick={signOut}>Sair</Button></div>;
  if (ctx.roles.length === 0) return (
    <div className="mx-auto max-w-md p-6 text-center">
      <ShieldAlert className="mx-auto h-12 w-12 text-amber-600" />
      <h1 className="mt-3 text-xl font-bold">Sem permissão</h1>
      <p className="mt-2 text-gray-600">Sua conta ({ctx.email}) ainda não tem um perfil. Peça ao administrador para liberar seu acesso.</p>
      <Button className="mt-4" variant="secondary" onClick={signOut}>Sair</Button>
    </div>
  );

  const items = NAV.filter((n) => can(...n.roles));
  const home = items[0]?.to ?? 'pedidos';
  const events = ctx.events ?? [];

  const nav = (
    <nav className="flex flex-col gap-1 p-3" aria-label="Menu da equipe">
      {items.map((n) => (
        <NavLink key={n.to} to={`/equipe/${n.to}`} onClick={() => setOpen(false)}
          className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-white text-dark shadow' : 'text-white/85 hover:bg-white/10'}`}>
          <n.icon className="h-5 w-5" /> {n.label}
        </NavLink>
      ))}
      <a href={`/painel/${event?.slug ?? ''}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/10"><Tv className="h-5 w-5" /> Painel de senhas ↗</a>
      <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/10"><Store className="h-5 w-5" /> Ver site dos clientes ↗</a>
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print hidden w-64 shrink-0 bg-dark lg:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Link to="/equipe" className="flex items-center gap-2 px-4 py-4 text-white"><Logo className="h-10 w-10 bg-white/10" src={ctx.settings?.logo_url} /><span className="text-lg font-extrabold">{ctx.settings?.business_name ?? 'SmartFood'}</span></Link>
          <div className="flex-1 overflow-y-auto">{nav}</div>
          <UserBox name={ctx.full_name || ctx.email} roles={ctx.roles} onOut={signOut} />
        </div>
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="flex w-72 flex-col bg-dark">
            <div className="flex items-center justify-between px-4 py-3 text-white"><span className="font-extrabold">Menu</span><button onClick={() => setOpen(false)} aria-label="Fechar menu"><X /></button></div>
            <div className="flex-1 overflow-y-auto">{nav}</div>
            <UserBox name={ctx.full_name || ctx.email} roles={ctx.roles} onOut={signOut} />
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setOpen(false)} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-black/5 bg-white/90 px-3 py-2 backdrop-blur">
          <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu /></button>
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className="hidden text-sm font-semibold text-gray-500 sm:inline">Evento:</span>
            <select className="input max-w-md py-2" value={eventId ?? ''} onChange={(e) => setEventId(e.target.value)} aria-label="Evento selecionado" data-testid="event-select">
              {events.length === 0 && <option value="">Nenhum evento — crie um em Eventos</option>}
              {events.map((e) => <option key={e.id} value={e.id}>{e.is_demo ? '[DEMO] ' : ''}{e.name} — {EVENT_STATUS_LABEL[e.status]}</option>)}
            </select>
          </label>
          {event?.is_demo && <span className="hidden rounded-full bg-accent px-3 py-1 text-xs font-bold text-dark sm:inline">DEMONSTRAÇÃO</span>}
        </header>
        <main className="p-3 sm:p-5">
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route index element={<Navigate to={`/equipe/${home}`} replace />} />
              {items.map((n) => (
                <Route key={n.to} path={n.to} element={n.needsEvent && !eventId ? <NoEvent admin={can('admin')} /> : n.el} />
              ))}
              <Route path="*" element={<div className="card p-6"><p className="font-semibold">Você não tem acesso a esta área.</p><Link to="/equipe" className="text-primary underline">Voltar</Link></div>} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function UserBox({ name, roles, onOut }: { name: string; roles: Role[]; onOut: () => void }) {
  return (
    <div className="border-t border-white/10 p-3 text-white">
      <p className="truncate text-sm font-semibold">{name}</p>
      <p className="truncate text-xs text-white/60">{roles.map((r) => ROLE_LABEL[r]).join(', ')}</p>
      <button onClick={onOut} className="mt-2 flex items-center gap-2 text-sm text-white/80 hover:text-white"><LogOut className="h-4 w-4" /> Sair</button>
    </div>
  );
}

function NoEvent({ admin }: { admin: boolean }) {
  return (
    <div className="card mx-auto max-w-lg p-6 text-center">
      <CalendarDays className="mx-auto h-10 w-10 text-primary" />
      <p className="mt-2 text-lg font-bold">Nenhum evento selecionado</p>
      <p className="text-gray-600">{admin ? 'Crie um evento (ou uma demonstração) em Eventos.' : 'Peça ao administrador para criar e abrir o evento.'}</p>
      {admin && <Link to="/equipe/eventos"><Button className="mt-3">Ir para Eventos</Button></Link>}
    </div>
  );
}
