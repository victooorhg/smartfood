import { Link, useParams } from 'react-router-dom';
import { Cpu, QrCode, Rocket, Smartphone, Users } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import type { MenuData } from '../../lib/types';
import { Button, Spinner } from '../../components/ui';
import { Logo, useEventTheme } from '../../components/common';

/** Página pública de apresentação do empreendimento. */
export default function AboutPage() {
  const { slug } = useParams();
  const { data } = useLiveData<MenuData>(() => rpc<MenuData>('get_public_menu', { p_slug: slug ?? null }), [slug], { pollMs: 120000 });
  useEventTheme(data?.event?.colors);
  if (!data) return <Spinner />;
  const s = data.settings; const e = data.event;
  return (
    <div className="min-h-screen">
      <section className="bg-dark px-4 py-14 text-center text-white">
        <Logo src={e?.logo_url ?? s.logo_url} className="mx-auto h-24 w-24 bg-white/10" />
        <h1 className="mt-4 text-4xl font-black">{s.business_name}</h1>
        <p className="mt-1 text-xl font-semibold text-accent">{s.slogan}</p>
        <p className="mx-auto mt-4 max-w-xl text-white/80">{s.project_name} · {s.class_name} · {s.school_name}</p>
        {e && <Link to={`/e/${e.slug}`}><Button variant="accent" size="lg" className="mt-6">Ver cardápio e pedir</Button></Link>}
      </section>
      <main className="mx-auto max-w-4xl px-4 py-10">
        {s.about_text && <p className="mx-auto mb-8 max-w-2xl whitespace-pre-line text-center text-lg text-gray-700">{s.about_text}</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [QrCode, 'Cardápio por QR Code', 'Escaneie, escolha e peça sem fila.'],
            [Smartphone, 'Acompanhe pelo celular', 'Veja quando seu pedido fica pronto.'],
            [Cpu, 'Gestão digital', 'Estoque, caixa e relatórios automáticos.'],
            [Users, 'Feito por estudantes', 'Empreendedorismo e tecnologia na prática.'],
          ].map(([Icon, t, d]) => {
            const I = Icon as typeof Rocket;
            return (
              <div key={t as string} className="card p-5 text-center">
                <I className="mx-auto h-10 w-10 text-primary" />
                <h2 className="mt-2 font-bold text-dark">{t as string}</h2>
                <p className="text-sm text-gray-600">{d as string}</p>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
