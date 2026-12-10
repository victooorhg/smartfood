import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { uploadImage } from '../lib/upload';
import { Button } from './ui';

export default function ImageInput({ value, onChange, folder, label = 'Imagem' }: { value: string; onChange: (v: string) => void; folder: 'produtos' | 'logos' | 'banners' | 'pix'; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr(null);
    try { onChange(await uploadImage(f, folder)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-gray-100 ring-1 ring-gray-200">
          {busy ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : value ? <img src={value} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6 text-gray-400" />}
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => ref.current?.click()} disabled={busy}><ImagePlus className="h-4 w-4" /> Enviar foto</Button>
            {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange('')}><X className="h-4 w-4" /> Remover</Button>}
          </div>
          <input className="input py-1.5 text-sm" placeholder="ou cole o endereço da imagem (https://… ou /img/…)" value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      {err && <p className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}
