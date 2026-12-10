import { Link } from 'react-router-dom';
import { ArrowLeft, Receipt, Star } from 'lucide-react';
import { listSavedOrders } from '../../lib/orderHistory';
import { brl, dateTime, orderNo } from '../../lib/format';
import { Button, EmptyState } from '../../components/ui';
import { Logo } from '../../components/common';

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen pb-10">
      <header className="bg-dark text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Link to="/" className="rounded-xl p-2 hover:bg-white/10" aria-label="Voltar"><ArrowLeft className="h-5 w-5" /></Link>
          <h1 className="text-lg font-bold">{title}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pt-4">{children}</main>
    </div>
  );
}

export function MyOrdersPage() {
  const orders = listSavedOrders();
  return (
    <Shell title="Meus pedidos">
      <p className="mb-3 text-sm text-gray-600">Pedidos feitos <strong>neste aparelho</strong>. Toque para acompanhar.</p>
      {orders.length === 0 ? (
        <EmptyState icon={<Receipt className="h-8 w-8" />} title="Nenhum pedido neste aparelho">
          Se você fez o pedido em outro celular, use o link recebido lá. Se fez no balcão, acompanhe pelo painel de senhas.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.code}>
              <Link to={`/pedido/${o.code}`} className="card flex items-center justify-between gap-3 p-4 hover:ring-primary/40">
                <div>
                  <p className="text-xl font-black text-dark">Nº {orderNo(o.number)}</p>
                  <p className="text-sm text-gray-500">{o.eventName} · {dateTime(o.createdAt)}</p>
                </div>
                <span className="font-bold tabular-nums">{brl(o.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

export function ReviewInfoPage() {
  const orders = listSavedOrders();
  return (
    <Shell title="Avalie a SmartFood">
      <div className="card p-5">
        <div className="flex items-center gap-3"><Star className="h-8 w-8 fill-accent text-accent" /><h2 className="text-xl font-bold text-dark">Sua opinião ajuda a turma!</h2></div>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-gray-700">
          <li>Depois de <strong>retirar</strong> seu pedido, abra a página de acompanhamento (o mesmo link do pedido).</li>
          <li>Dê de 1 a 5 estrelas para produto, atendimento, rapidez, sistema digital e satisfação geral.</li>
          <li>Se quiser, deixe um comentário. Não pedimos nenhum dado pessoal.</li>
        </ol>
        <p className="mt-3 text-sm text-gray-500">Cada pedido pode ser avaliado uma vez.</p>
      </div>
      {orders.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 font-bold text-dark">Seus pedidos neste aparelho</h3>
          <ul className="space-y-2">
            {orders.slice(0, 5).map((o) => (
              <li key={o.code}><Link to={`/pedido/${o.code}`} className="card flex justify-between p-4"><span className="font-bold">Pedido nº {orderNo(o.number)}</span><span className="text-primary font-semibold">Avaliar →</span></Link></li>
            ))}
          </ul>
        </div>
      )}
    </Shell>
  );
}

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
      <Logo className="h-20 w-20" />
      <h1 className="mt-4 text-2xl font-bold text-dark">Página não encontrada</h1>
      <p className="mt-2 text-gray-600">Confira o endereço ou volte ao cardápio.</p>
      <Link to="/"><Button className="mt-4">Ir para o cardápio</Button></Link>
    </div>
  );
}
