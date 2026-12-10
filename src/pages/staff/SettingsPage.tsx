import { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { buildPixPayload } from '../../lib/pix';
import type { Settings } from '../../lib/types';
import { Button, Field, Spinner, Toggle, useToast } from '../../components/ui';
import { QrImage } from '../../components/common';
import ImageInput from '../../components/ImageInput';

export default function SettingsPage() {
  const { ctx, reload } = useAuth();
  const toast = useToast();
  const [v, setV] = useState<Settings | null>(ctx?.settings ?? null);
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => {
    if (!v?.pix_key) return null;
    try { return buildPixPayload({ key: v.pix_key, name: v.pix_receiver_name ?? '', city: v.pix_city ?? '', amountCents: 100, txid: 'TESTE' }); } catch { return null; }
  }, [v?.pix_key, v?.pix_receiver_name, v?.pix_city]);
  if (!v) return <Spinner />;
  const set = <K extends keyof Settings>(k: K, val: Settings[K]) => setV({ ...v, [k]: val });
  const save = async () => {
    setBusy(true);
    try { await rpc('admin_update_settings', { p: v }); toast('Configurações salvas'); await reload(); } catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold text-dark">Configurações gerais</h1><Button loading={busy} onClick={save} data-testid="save-settings"><Save className="h-4 w-4" /> Salvar</Button></div>

      <section className="card grid gap-3 p-4 sm:grid-cols-2">
        <h2 className="text-lg font-bold sm:col-span-2">Identidade</h2>
        <Field label="Nome da lanchonete"><input className="input" value={v.business_name} maxLength={60} onChange={(e) => set('business_name', e.target.value)} /></Field>
        <Field label="Slogan"><input className="input" value={v.slogan} maxLength={120} onChange={(e) => set('slogan', e.target.value)} /></Field>
        <Field label="Escola"><input className="input" value={v.school_name} maxLength={120} onChange={(e) => set('school_name', e.target.value)} /></Field>
        <Field label="Projeto"><input className="input" value={v.project_name} maxLength={120} onChange={(e) => set('project_name', e.target.value)} /></Field>
        <Field label="Turma"><input className="input" value={v.class_name} maxLength={80} onChange={(e) => set('class_name', e.target.value)} /></Field>
        <ImageInput value={v.logo_url ?? ''} onChange={(x) => set('logo_url', x || null)} folder="logos" label="Logotipo (vazio = logotipo SmartFood)" />
        <Field label="Texto de apresentação (página Sobre)" className="sm:col-span-2"><textarea className="input" rows={3} maxLength={2000} value={v.about_text} onChange={(e) => set('about_text', e.target.value)} /></Field>
        <Field label="Endereço público do site" className="sm:col-span-2" hint="Ex.: https://smartfood.pages.dev — usado nos QR Codes. Se vazio, usa o endereço aberto no navegador.">
          <input className="input" value={v.public_base_url ?? ''} placeholder="https://..." onChange={(e) => set('public_base_url', e.target.value || null)} data-testid="public-url" />
        </Field>
      </section>

      <section className="card grid gap-3 p-4 sm:grid-cols-2">
        <h2 className="text-lg font-bold sm:col-span-2">Pix</h2>
        <div className="sm:col-span-2"><Toggle checked={v.pix_enabled} onChange={(x) => set('pix_enabled', x)} label="Aceitar Pix" /></div>
        <Field label="Chave Pix" hint="Telefone no formato +5585999998888; CPF/CNPJ só números; ou e-mail; ou chave aleatória."><input className="input" value={v.pix_key ?? ''} maxLength={77} onChange={(e) => set('pix_key', e.target.value || null)} /></Field>
        <Field label="Nome do recebedor (até 25 letras)"><input className="input" value={v.pix_receiver_name ?? ''} maxLength={25} onChange={(e) => set('pix_receiver_name', e.target.value || null)} /></Field>
        <Field label="Cidade do recebedor (até 15 letras)"><input className="input" value={v.pix_city ?? ''} maxLength={15} onChange={(e) => set('pix_city', e.target.value || null)} /></Field>
        <div className="flex items-end"><Toggle checked={v.pix_show_qr} onChange={(x) => set('pix_show_qr', x)} label="Mostrar QR Code Pix com valor" /></div>
        <Field label="Instruções de pagamento" className="sm:col-span-2"><textarea className="input" rows={2} maxLength={500} value={v.pix_instructions} onChange={(e) => set('pix_instructions', e.target.value)} /></Field>
        <div className="sm:col-span-2"><ImageInput value={v.pix_static_qr_url ?? ''} onChange={(x) => set('pix_static_qr_url', x || null)} folder="pix" label="QR Code Pix pronto do banco (alternativa, se não usar a chave)" /></div>
        {preview && (
          <div className="flex items-center gap-4 rounded-xl bg-gray-50 p-3 sm:col-span-2">
            <QrImage value={preview} size={120} />
            <p className="text-sm text-gray-700"><strong>Teste:</strong> escaneie com o app do seu banco. Deve aparecer o recebedor correto e <strong>R$ 1,00</strong>. Não precisa concluir o pagamento.</p>
          </div>
        )}
      </section>

      <section className="card grid gap-3 p-4 sm:grid-cols-2">
        <h2 className="text-lg font-bold sm:col-span-2">Pedidos</h2>
        <div className="sm:col-span-2"><Toggle checked={v.cash_enabled} onChange={(x) => set('cash_enabled', x)} label="Aceitar dinheiro" /></div>
        <Field label="Máximo de itens por pedido"><input className="input" type="number" min={1} max={200} value={v.max_items_per_order} onChange={(e) => set('max_items_per_order', Number(e.target.value))} /></Field>
        <Field label="Limite de pedidos online por minuto (evento todo)" hint="Proteção contra abuso. Cada aparelho pode fazer até 5 pedidos por minuto."><input className="input" type="number" min={1} max={1000} value={v.max_orders_per_minute} onChange={(e) => set('max_orders_per_minute', Number(e.target.value))} /></Field>
      </section>
    </div>
  );
}
