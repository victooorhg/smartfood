import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { buildPixPayload } from '../lib/pix';
import { brl } from '../lib/format';
import type { PixInfo } from '../lib/types';
import { QrImage } from './common';
import { Button } from './ui';

export default function PixPayment({ pix, amountCents, orderNumber }: { pix: PixInfo; amountCents: number; orderNumber: number }) {
  const [copied, setCopied] = useState(false);
  const payload = useMemo(() => {
    if (!pix.key) return null;
    try {
      return buildPixPayload({ key: pix.key, name: pix.receiver_name ?? 'SMARTFOOD', city: pix.city ?? 'FORTALEZA', amountCents, txid: pix.txid });
    } catch { return null; }
  }, [pix, amountCents]);

  const copy = async () => {
    if (!payload) return;
    try { await navigator.clipboard.writeText(payload); } catch {
      const ta = document.createElement('textarea'); ta.value = payload; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="rounded-2xl bg-white p-4 ring-2 ring-primary/40" data-testid="pix-box">
      <p className="text-center font-bold text-dark">Pague {brl(amountCents)} com Pix</p>
      {payload && pix.show_qr && <div className="mt-3 flex justify-center"><QrImage value={payload} size={220} /></div>}
      {!payload && pix.static_qr_url && (
        <div className="mt-3 flex flex-col items-center">
          <img src={pix.static_qr_url} alt="QR Code Pix da lanchonete" className="h-56 w-56 object-contain" />
          <p className="mt-1 text-center text-sm font-semibold text-amber-800">Digite o valor {brl(amountCents)} no app do banco.</p>
        </div>
      )}
      {payload && (
        <div className="mt-3">
          <p className="label">Pix copia e cola</p>
          <div className="flex gap-2">
            <input readOnly value={payload} className="input font-mono text-xs" aria-label="Código Pix copia e cola" onFocus={(e) => e.currentTarget.select()} data-testid="pix-payload" />
            <Button onClick={copy} variant={copied ? 'secondary' : 'primary'} aria-label="Copiar código Pix">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'Copiado' : 'Copiar'}</Button>
          </div>
        </div>
      )}
      {!payload && !pix.static_qr_url && <p className="mt-2 text-center text-sm text-gray-700">Peça o QR Code Pix no caixa e informe o pedido nº {String(orderNumber).padStart(3, '0')}.</p>}
      {pix.receiver_name && <p className="mt-3 text-center text-sm text-gray-600">Recebedor: <strong>{pix.receiver_name}</strong>{pix.city ? ` · ${pix.city}` : ''}</p>}
      <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{pix.instructions}</p>
    </div>
  );
}
