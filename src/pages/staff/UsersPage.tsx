import { useState } from 'react';
import { ExternalLink, Pencil, UserPlus } from 'lucide-react';
import { rpc, toApiError } from '../../lib/api';
import { useLiveData } from '../../lib/hooks';
import { dateTime } from '../../lib/format';
import { ROLE_LABEL } from '../../lib/status';
import type { Role } from '../../lib/types';
import { Badge, Button, ErrorBox, Field, Modal, Spinner, Toggle, useToast } from '../../components/ui';

interface U { id: string; email: string; full_name: string; active: boolean; has_profile: boolean; roles: Role[]; created_at: string }
const ROLES: Role[] = ['admin', 'financeiro', 'preparacao', 'atendimento'];
const ROLE_HELP: Record<Role, string> = {
  admin: 'Tudo: eventos, produtos, estoque, usuários e configurações.',
  financeiro: 'Confirma pagamentos, caixa, despesas, estornos e relatórios.',
  preparacao: 'Vê pedidos pagos e marca "em preparação" e "pronto".',
  atendimento: 'Vendas no balcão, vê pedidos e confirma entregas.',
};

export default function UsersPage() {
  const toast = useToast();
  const { data, error, loading, refresh } = useLiveData<U[]>(() => rpc<U[]>('admin_list_users'), [], { pollMs: 60000 });
  const [edit, setEdit] = useState<U | null>(null);
  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error ?? 'Erro'} onRetry={refresh} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-dark">Usuários e permissões</h1>
      <div className="card flex gap-3 p-4 text-sm text-gray-700">
        <UserPlus className="h-6 w-6 shrink-0 text-primary" />
        <div>
          <p className="font-semibold">Como cadastrar um novo integrante da equipe</p>
          <ol className="mt-1 list-decimal pl-5">
            <li>No site do Supabase, abra <strong>Authentication → Users → Add user → Create new user</strong>.</li>
            <li>Informe o e-mail e uma senha, marque <strong>Auto Confirm User</strong> e clique em <strong>Create user</strong>.</li>
            <li>Volte aqui, clique em <strong>Atualizar</strong>, escolha a pessoa e marque os perfis.</li>
          </ol>
          <p className="mt-1">Não existe cadastro público: só quem tem acesso ao painel do Supabase cria contas. Sem perfil, a conta não acessa nada.</p>
          <a className="mt-1 inline-flex items-center gap-1 font-semibold text-primary underline" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Abrir Supabase <ExternalLink className="h-3.5 w-3.5" /></a>
        </div>
      </div>
      <Button variant="secondary" size="sm" onClick={refresh}>Atualizar</Button>
      <div className="card divide-y divide-gray-100">
        {data.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 p-3" data-testid="user-row">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{u.full_name || '(sem nome)'} <span className="font-normal text-gray-500">· {u.email}</span></p>
              <p className="mt-1 flex flex-wrap gap-1">
                {u.roles.length === 0 && <Badge className="bg-gray-100 text-gray-600 ring-gray-300">Sem acesso</Badge>}
                {u.roles.map((r) => <Badge key={r} className="bg-primary/10 text-primary ring-primary/30">{ROLE_LABEL[r]}</Badge>)}
                {u.has_profile && !u.active && <Badge className="bg-red-50 text-red-700 ring-red-200">Desativado</Badge>}
              </p>
              <p className="text-xs text-gray-400">Criado em {dateTime(u.created_at)}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setEdit(u)}><Pencil className="h-4 w-4" /> Permissões</Button>
          </div>
        ))}
      </div>
      {edit && <EditUser u={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void refresh(); toast('Permissões salvas'); }} />}
    </div>
  );
}

function EditUser({ u, onClose, onSaved }: { u: U; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(u.full_name);
  const [roles, setRoles] = useState<Role[]>(u.roles);
  const [active, setActive] = useState(u.has_profile ? u.active : true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await rpc('admin_set_user_access', { p_user_id: u.id, p_full_name: name.trim(), p_roles: roles, p_active: active }); onSaved(); }
    catch (e) { toast(toApiError(e).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={u.email} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Nome"><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="space-y-2">
          {ROLES.map((r) => (
            <label key={r} className="flex items-start gap-3 rounded-xl p-2 ring-1 ring-gray-200">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />
              <span><span className="font-semibold">{ROLE_LABEL[r]}</span><span className="block text-sm text-gray-500">{ROLE_HELP[r]}</span></span>
            </label>
          ))}
        </div>
        <Toggle checked={active} onChange={setActive} label="Acesso ativo" description="Desative quando a pessoa sair da equipe." />
      </div>
    </Modal>
  );
}
