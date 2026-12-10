import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Copy, Download, FileImage, Printer } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { downloadText } from '../../lib/csv';
import { Button, useToast } from '../../components/ui';
import { QrImage } from '../../components/common';

/** Gera QR Codes com o endereço público real (configurações) e o cartaz A4. */
export default function QrPage() {
  const { ctx, event } = useAuth();
  const toast = useToast();
  const s = ctx?.settings;
  const envBase = (import.meta.env.VITE_PUBLIC_BASE_URL as string | undefined)?.replace(/\/$/, '');
  const base = s?.public_base_url || envBase || window.location.origin;
  const isLocal = /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(base);
  const slug = event?.slug ?? '';
  const targets = [
    { key: 'cardapio', title: 'Cardápio digital', url: `${base}/e/${slug}` },
    { key: 'avaliacao', title: 'Avaliação (instruções)', url: `${base}/avaliar` },
    { key: 'painel', title: 'Painel de senhas', url: `${base}/painel/${slug}` },
    { key: 'sobre', title: 'Apresentação do empreendimento', url: `${base}/sobre/${slug}` },
  ];
  const [poster, setPoster] = useState(false);

  const png = async (url: string, name: string) => {
    const data = await QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#163D32', light: '#FFFFFF' } });
    const a = document.createElement('a'); a.href = data; a.download = `qrcode-${name}.png`; a.click();
  };
  const svg = async (url: string, name: string) => {
    const text = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#163D32', light: '#FFFFFF' } });
    downloadText(`qrcode-${name}.svg`, text, 'image/svg+xml');
  };
  const copy = async (url: string) => { try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { toast(url, 'info'); } };

  if (poster) return <Poster url={targets[0].url} onBack={() => setPoster(false)} business={s?.business_name ?? 'SmartFood'} slogan={s?.slogan ?? ''} school={s?.school_name ?? ''} project={s?.project_name ?? ''} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold text-dark">QR Codes e cartaz</h1>
        <Button variant="accent" onClick={() => setPoster(true)} data-testid="open-poster"><FileImage className="h-4 w-4" /> Cartaz A4 do cardápio</Button>
      </div>
      {isLocal && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200"><AlertTriangle className="h-5 w-5 shrink-0" />
          O endereço atual é local ({base}). Celulares de visitantes não conseguem abrir. Configure o “Endereço público do site” em Configurações (ex.: https://smartfood.pages.dev) antes de imprimir.</p>
      )}
      <p className="text-sm text-gray-600">Endereço base: <strong>{base}</strong> · Evento: <strong>{event?.name}</strong></p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {targets.map((t) => (
          <article key={t.key} className="card flex flex-col items-center p-4 text-center" data-testid="qr-card">
            <h2 className="font-bold text-dark">{t.title}</h2>
            <QrImage value={t.url} size={180} className="my-3" />
            <p className="break-all text-xs text-gray-500" data-testid="qr-url">{t.url}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1">
              <Button size="sm" variant="secondary" onClick={() => png(t.url, `${t.key}-${slug}`)}><Download className="h-4 w-4" /> PNG</Button>
              <Button size="sm" variant="secondary" onClick={() => svg(t.url, `${t.key}-${slug}`)}><Download className="h-4 w-4" /> SVG</Button>
              <Button size="sm" variant="ghost" onClick={() => copy(t.url)}><Copy className="h-4 w-4" /> Link</Button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function Poster({ url, onBack, business, slogan, school, project }: { url: string; onBack: () => void; business: string; slogan: string; school: string; project: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'H', color: { dark: '#163D32', light: '#FFFFFF' } }).then(setSvg); }, [url]);
  const projShort = project.split('—').pop()?.trim() || 'JEPP';
  const schoolShort = school.split('—')[0].trim();
  return (
    <div>
      <div className="no-print mb-3 flex gap-2"><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir cartaz</Button><Button variant="ghost" onClick={onBack}>Voltar</Button></div>
      <style>{`@page { size: A4; margin: 0 } @media print { aside, header { display: none !important } main { padding: 0 !important } }`}</style>
      <div className="mx-auto flex aspect-[210/297] w-full max-w-[210mm] flex-col items-center justify-between bg-[#FFF8ED] p-[12mm] text-center text-[#163D32] shadow-xl print:shadow-none" data-testid="poster">
        <div>
          <img src="/logo-mark.svg" alt="" className="mx-auto h-[28mm] w-[28mm]" />
          <h1 className="mt-2 text-[16mm] font-black leading-none tracking-tight">{business.toUpperCase()}</h1>
          <p className="mt-1 text-[7mm] font-bold text-[#F59E0B]">{slogan}</p>
        </div>
        <div className="rounded-[6mm] bg-white p-[5mm] shadow-lg ring-[2mm] ring-[#16A34A]">
          <div className="h-[85mm] w-[85mm] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
        <ol className="space-y-[1.5mm] text-left text-[6mm] font-bold">
          {['Abra a câmera do celular.', 'Escaneie o QR Code.', 'Escolha seus produtos.', 'Faça seu pedido.', 'Acompanhe sua senha.'].map((t, i) => (
            <li key={t} className="flex items-center gap-[3mm]"><span className="grid h-[9mm] w-[9mm] place-items-center rounded-full bg-[#16A34A] text-[5mm] text-white">{i + 1}</span>{t}</li>
          ))}
        </ol>
        <div className="text-[4.5mm]">
          <p className="font-bold">{projShort} — {schoolShort}</p>
          <p className="text-[3.5mm] opacity-70">Sem celular? Peça no balcão! · {url.replace(/^https?:\/\//, '')}</p>
        </div>
      </div>
    </div>
  );
}
