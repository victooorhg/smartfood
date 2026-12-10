import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { Button, ErrorBox, Field } from '../../components/ui';
import { Logo } from '../../components/common';

export default function LoginPage() {
  const { session, ctx, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (session && ctx) return <Navigate to="/equipe" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await signIn(email, password); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-dark p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <div className="flex flex-col items-center text-center">
          <Logo className="h-16 w-16" />
          <h1 className="mt-3 text-2xl font-extrabold text-dark">Área da equipe</h1>
          <p className="text-sm text-gray-500">Acesso restrito aos estudantes e professores da SmartFood.</p>
        </div>
        <div className="mt-5 space-y-3">
          <Field label="E-mail"><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Senha"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {err && <ErrorBox error={err} title="Não foi possível entrar" />}
          <Button type="submit" className="w-full" size="lg" loading={busy}><Lock className="h-4 w-4" /> Entrar</Button>
        </div>
        <p className="mt-4 text-center text-xs text-gray-500">Não tem acesso? Peça ao administrador da turma. <br /><Link to="/" className="underline">Voltar ao cardápio</Link></p>
      </form>
    </div>
  );
}
