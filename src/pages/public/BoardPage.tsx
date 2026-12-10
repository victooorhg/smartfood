import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bell, BellOff, ChefHat, Maximize, PartyPopper } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useLiveData, useNow, useOnline } from '../../lib/hooks';
import { orderNo } from '../../lib/format';
import { beep, unlockAudio } from '../../lib/sound';
import { Logo } from '../../components/common';

interface Board {
  event: { name: string; slug: string; logo_url: string | null; status: string; colors: { primary: string; accent: string; board_bg: string; board_fg: string } } | null;
  business: { name: string; slogan: string; logo_url: string | null };
  preparing: number[];
  ready: { n: number; ready_at: string }[];
}

/** Painel público de senhas: só números, sem nomes nem valores. */
export default function BoardPage() {
  const { slug } = useParams();
  const { data, error } = useLiveData<Board>(() => rpc<Board>('get_public_board', { p_slug: slug ?? null }, { retries: 1 }), [slug], { pollMs: 3000 });
  const online = useOnline();
  const now = useNow(1000);
  const [sound, setSound] = useState(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const known = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.ready.map((r) => r.n));
    if (known.current) {
      const added = [...ids].filter((n) => !known.current!.has(n));
      if (added.length) {
        setFresh(new Set(added));
        if (sound) beep('ready');
        setTimeout(() => setFresh(new Set()), 8000);
      }
    }
    known.current = ids;
  }, [data, sound]);

  const c = data?.event?.colors;
  const bg = c?.board_bg ?? '#0B1F19';
  const fg = c?.board_fg ?? '#FFFFFF';
  const accent = c?.accent ?? '#F59E0B';
  const primary = c?.primary ?? '#16A34A';

  return (
    <div className="flex min-h-screen flex-col" style={{ background: bg, color: fg }}>
      <header className="flex items-center gap-4 px-6 py-4">
        <Logo src={data?.event?.logo_url ?? data?.business.logo_url} className="h-16 w-16 bg-white/10" />
        <div className="flex-1">
          <h1 className="text-3xl font-black">{data?.business.name ?? 'SmartFood'}</h1>
          <p className="text-lg opacity-80">{data?.event?.name ?? data?.business.slogan}</p>
        </div>
        <div className="text-right">
          <p className="text-4xl font-black tabular-nums">{new Date(now).toLocaleTimeString('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit' })}</p>
          {(!online || error) && <p className="text-sm font-bold text-red-300">Reconectando…</p>}
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={() => { const v = !sound; setSound(v); if (v) { unlockAudio(); beep('ready'); } }} className="rounded-xl bg-white/10 p-3" aria-label={sound ? 'Desligar som' : 'Ligar som'} title="Aviso sonoro">
            {sound ? <Bell className="h-6 w-6" /> : <BellOff className="h-6 w-6" />}
          </button>
          <button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="rounded-xl bg-white/10 p-3" aria-label="Tela cheia" title="Tela cheia"><Maximize className="h-6 w-6" /></button>
        </div>
      </header>

      {!data?.event ? (
        <div className="grid flex-1 place-items-center text-3xl font-bold opacity-80">Nenhum evento aberto</div>
      ) : (
        <main className="grid flex-1 gap-6 px-6 pb-6 lg:grid-cols-2">
          <section className="flex flex-col rounded-3xl bg-white/5 p-6" aria-label="Pedidos em preparação">
            <h2 className="mb-4 flex items-center gap-3 text-3xl font-black uppercase tracking-wide" style={{ color: accent }}><ChefHat className="h-9 w-9" /> Em preparação</h2>
            <div className="grid grid-cols-3 gap-4 xl:grid-cols-4" data-testid="board-preparing">
              {data.preparing.slice(0, 20).map((n) => (
                <div key={n} className="rounded-2xl bg-white/10 py-4 text-center text-5xl font-black tabular-nums xl:text-6xl">{orderNo(n)}</div>
              ))}
            </div>
            {data.preparing.length === 0 && <p className="text-xl opacity-60">Nenhum pedido em preparação</p>}
          </section>
          <section className="flex flex-col rounded-3xl p-6" style={{ background: `${primary}33` }} aria-label="Pedidos prontos para retirada">
            <h2 className="mb-4 flex items-center gap-3 text-3xl font-black uppercase tracking-wide" style={{ color: primary }}><PartyPopper className="h-9 w-9" /> Pronto! Pode retirar</h2>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-3" data-testid="board-ready">
              {data.ready.slice(0, 15).map((r) => (
                <div key={r.n} className={`rounded-2xl py-5 text-center text-6xl font-black tabular-nums xl:text-7xl ${fresh.has(r.n) ? 'animate-flash' : ''}`}
                  style={{ background: fresh.has(r.n) ? accent : primary, color: fresh.has(r.n) ? '#111' : '#fff' }}>{orderNo(r.n)}</div>
              ))}
            </div>
            {data.ready.length === 0 && <p className="text-xl opacity-60">Aguarde sua senha aparecer aqui</p>}
          </section>
        </main>
      )}
      <footer className="px-6 pb-4 text-center text-lg opacity-70">Acompanhe também pelo celular, no link do seu pedido. {data?.event?.status === 'pausado' && '· Pedidos pausados no momento'}</footer>
    </div>
  );
}
