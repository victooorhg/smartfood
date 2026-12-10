import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Cloud, CloudOff, Wifi, WifiOff } from 'lucide-react';
import { useOnline } from '../lib/hooks';
import type { EventColors } from '../lib/types';

export function Logo({ src, className = 'h-10 w-10', alt = 'SmartFood' }: { src?: string | null; className?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  return <img src={!src || failed ? '/logo-mark.svg' : src} onError={() => setFailed(true)} alt={alt} className={`${className} rounded-xl object-contain`} />;
}

export function ProductImage({ src, alt, className = '' }: { src: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return <img src={!src || failed ? '/img/products/placeholder.svg' : src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}

/** Aplica as cores do evento nas variáveis CSS. */
export function useEventTheme(colors?: Partial<EventColors> | null) {
  useEffect(() => {
    if (!colors) return;
    const r = document.documentElement.style;
    const hex = /^#[0-9a-fA-F]{6}$/;
    if (colors.primary && hex.test(colors.primary)) r.setProperty('--c-primary', colors.primary);
    if (colors.dark && hex.test(colors.dark)) r.setProperty('--c-dark', colors.dark);
    if (colors.accent && hex.test(colors.accent)) r.setProperty('--c-accent', colors.accent);
    if (colors.background && hex.test(colors.background)) r.setProperty('--c-bg', colors.background);
  }, [colors?.primary, colors?.dark, colors?.accent, colors?.background]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function ConnectionPill({ realtime, error, lastUpdate }: { realtime?: boolean; error?: unknown; lastUpdate?: number | null }) {
  const online = useOnline();
  let icon: ReactNode; let text: string; let cls: string;
  if (!online) { icon = <WifiOff className="h-4 w-4" />; text = 'Sem internet'; cls = 'bg-red-100 text-red-800'; }
  else if (error) { icon = <CloudOff className="h-4 w-4" />; text = 'Reconectando…'; cls = 'bg-amber-100 text-amber-900'; }
  else if (realtime) { icon = <Wifi className="h-4 w-4" />; text = 'Ao vivo'; cls = 'bg-green-100 text-green-800'; }
  else { icon = <Cloud className="h-4 w-4" />; text = 'Atualização automática'; cls = 'bg-sky-100 text-sky-900'; }
  const title = lastUpdate ? `Última atualização: ${new Date(lastUpdate).toLocaleTimeString('pt-BR')}` : undefined;
  return <span title={title} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${cls}`} data-testid="connection-pill">{icon}{text}</span>;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-red-600 px-4 py-2 text-center text-sm font-semibold text-white no-print" role="alert">
      <WifiOff className="h-4 w-4" /> Você está sem internet. Seus dados ficam salvos neste aparelho; tente de novo quando a conexão voltar.
    </div>
  );
}

export function QrImage({ value, size = 240, className = '', dark = '#163D32' }: { value: string; size?: number; className?: string; dark?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark, light: '#FFFFFF' } })
      .then((u) => { if (alive) setSrc(u); }).catch(() => setSrc(null));
    return () => { alive = false; };
  }, [value, size, dark]);
  if (!src) return <div style={{ width: size, height: size }} className={`animate-pulse rounded-xl bg-gray-100 ${className}`} />;
  return <img src={src} width={size} height={size} alt="QR Code" className={className} data-testid="qr-image" />;
}

export function ConfigMissing() {
  return (
    <div className="mx-auto max-w-xl p-6">
      <div className="card p-6">
        <h1 className="text-2xl font-bold text-dark">SmartFood ainda não está conectado ao banco de dados</h1>
        <p className="mt-3 text-gray-700">Faltam as variáveis <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>.</p>
        <p className="mt-2 text-gray-700">Veja o passo a passo em <strong>SETUP.md</strong> (local) ou <strong>DEPLOY.md</strong> (Cloudflare Pages).</p>
      </div>
    </div>
  );
}

export function DemoRibbon() {
  return <div className="bg-accent px-4 py-1.5 text-center text-sm font-bold text-dark">MODO DEMONSTRAÇÃO — pedidos de treino, não são vendas reais</div>;
}
