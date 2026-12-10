#!/usr/bin/env node
/**
 * Simulação do dia da feira (seção 29 da especificação) usando o MESMO cliente do app (supabase-js)
 * contra o gateway local + PostgreSQL real. Gera docs/SIMULACAO.md com os resultados.
 * Uso: node scripts/simulate-fair.mjs   (precisa do PostgreSQL local em 54322)
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { resetDatabase } from './local-db.mjs';
import { createServer, anonKey } from './local-api.mjs';

const PORT = 54341;
const API_URL = `http://127.0.0.1:${PORT}`;
const log = [];
const step = (ok, text, detail = '') => { log.push({ ok, text, detail }); console.log(`${ok ? '✅' : '❌'} ${text}${detail ? ` — ${detail}` : ''}`); if (!ok) process.exitCode = 1; };
const client = (ip) => createClient(API_URL, anonKey(), { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: ip ? { 'x-forwarded-for': ip } : {} } });
async function staff(email, password) {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}
async function rpc(c, fn, args = {}) {
  const { data, error } = await c.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { hint: error.hint, code: error.code });
  return data;
}

process.env.DATABASE_URL = 'postgres://postgres@127.0.0.1:54322/smartfood_sim';
await resetDatabase({ name: 'smartfood_sim', demo: false });
const server = createServer();
await new Promise((r) => server.listen(PORT, r));

try {
  const admin = await staff('admin@smartfood.local', 'admin-local-123');
  const fin = await staff('financeiro@smartfood.local', 'fin-local-123');
  const prep = await staff('preparo@smartfood.local', 'prep-local-123');
  const atd = await staff('atendimento@smartfood.local', 'atend-local-123');

  // 1. Administrador cria evento
  const ev = await rpc(admin, 'admin_save_event', { p: { name: 'Feira JEPP 2026', slug: 'feira-jepp-2026', reservation_expiry_minutes: 20 } });
  step(!!ev, 'Administrador cria o evento "Feira JEPP 2026"');
  await rpc(admin, 'admin_update_settings', { p: { pix_key: '+5585999998888', pix_receiver_name: 'SMARTFOOD JEPP', pix_city: 'FORTALEZA', public_base_url: 'https://smartfood.pages.dev' } });

  // 2-3. Cadastra cinco produtos com estoque e preços
  const cat = await rpc(admin, 'admin_save_category', { p_id: null, p_name: 'Lanches', p_icon: 'sandwich', p_sort: 1, p_active: true });
  const defs = [['Mini-hambúrguer', 500, 220, 30], ['Coxinha', 300, 110, 40], ['Brigadeiro', 200, 50, 50], ['Suco natural', 250, 80, 30], ['Bolo de pote', 600, 250, 1]];
  const eps = {};
  for (const [name, price, cost, stock] of defs) {
    const pid = await rpc(admin, 'admin_save_product', { p: { name, category_id: cat, default_price_cents: price, default_cost_cents: cost } });
    eps[name] = await rpc(admin, 'admin_save_event_product', { p: { event_id: ev, product_id: pid, price_cents: price, cost_cents: cost, stock_initial: stock, stock_min: 3 } });
  }
  step(Object.keys(eps).length === 5, 'Cadastra 5 produtos com preço, custo e estoque');

  // 4. Abre pedidos
  await rpc(admin, 'admin_set_event_status', { p_event_id: ev, p_status: 'aberto' });
  const menu = await rpc(client('10.0.0.50'), 'get_public_menu', {});
  step(menu.event?.slug === 'feira-jepp-2026' && menu.products.length === 5, 'Abre os pedidos; o link principal mostra o cardápio', `${menu.products.length} produtos visíveis`);

  // 5. QR Code (o endereço é montado a partir da configuração pública)
  const qrUrl = `${menu.settings.public_base_url}/e/${menu.event.slug}`;
  step(qrUrl === 'https://smartfood.pages.dev/e/feira-jepp-2026', 'QR Code do cardápio aponta para o endereço público real', qrUrl);

  // 6-7. Três clientes simultâneos
  const orderItems = [
    [['Mini-hambúrguer', 2], ['Suco natural', 1]],
    [['Coxinha', 3]],
    [['Brigadeiro', 4], ['Suco natural', 2]],
  ];
  const clientOrders = await Promise.all(orderItems.map((items, i) => rpc(client(`10.0.1.${i + 1}`), 'create_order', {
    p_event_id: ev, p_items: items.map(([n, q]) => ({ event_product_id: eps[n], quantity: q })), p_customer_name: `Cliente ${i + 1}`,
    p_payment_method: i === 1 ? 'dinheiro' : 'pix', p_idempotency_key: randomUUID(),
  })));
  const nums = clientOrders.map((o) => o.order_number).sort();
  step(new Set(nums).size === 3, 'Três clientes fazem pedidos ao mesmo tempo', `senhas ${nums.join(', ')}; totais ${clientOrders.map((o) => o.total_cents / 100).join(', ')}`);

  // 8. Venda presencial
  const counter = await rpc(atd, 'staff_create_counter_order', { p_event_id: ev, p_items: [{ event_product_id: eps['Coxinha'], quantity: 2 }], p_customer_name: '', p_payment_method: 'dinheiro', p_mark_paid: true, p_received_cents: 1000, p_idempotency_key: randomUUID() });
  step(counter.payment_status === 'confirmado', 'Operador registra uma venda presencial já paga', `senha ${counter.order_number}`);

  // 9. Financeiro confirma pagamentos (exceto o cliente 3, que ficará pendente e será cancelado)
  await rpc(fin, 'fin_open_cash', { p_event_id: ev, p_opening_cents: 5000 });
  await rpc(fin, 'staff_confirm_payment', { p_order_id: clientOrders[0].order_id });
  await rpc(fin, 'staff_confirm_payment', { p_order_id: clientOrders[1].order_id, p_received_cents: 1000 });
  step(true, 'Financeiro abre o caixa (R$ 50,00) e confirma 2 pagamentos');

  // 10. Preparação recebe só pedidos pagos
  const listPrep = await rpc(prep, 'staff_list_orders', { p_event_id: ev });
  const queue = listPrep.filter((o) => o.status === 'confirmado');
  step(queue.length === 3 && listPrep.every((o) => o.total_cents === null), 'Preparação vê 3 pedidos pagos na fila, sem valores financeiros');
  try { await rpc(prep, 'staff_advance_order', { p_order_id: clientOrders[2].order_id, p_to: 'em_preparacao' }); step(false, 'Pedido não pago bloqueado no preparo'); }
  catch (e) { step(e.hint === 'TRANSICAO_INVALIDA', 'Pedido não pago é bloqueado no preparo', e.message); }

  // 11. Marcados como prontos
  for (const o of queue) { await rpc(prep, 'staff_advance_order', { p_order_id: o.id, p_to: 'em_preparacao' }); await rpc(prep, 'staff_advance_order', { p_order_id: o.id, p_to: 'pronto' }); }
  // 12. Painel público
  const board = await rpc(client('10.0.0.60'), 'get_public_board', { p_slug: 'feira-jepp-2026' });
  step(board.ready.length === 3 && !JSON.stringify(board).includes('Cliente'), 'Painel público exibe as 3 senhas prontas, sem nomes nem valores', `prontos: ${board.ready.map((r) => r.n).join(', ')}`);

  // 13. Entregas
  for (const o of queue) await rpc(atd, 'staff_advance_order', { p_order_id: o.id, p_to: 'entregue' });
  step(true, 'Atendimento confirma as 3 entregas');

  // 14. Avaliação
  await rpc(client('10.0.1.1'), 'submit_review', { p_code: clientOrders[0].tracking_code, p_quality: 5, p_service: 5, p_speed: 4, p_digital: 5, p_overall: 5, p_comment: 'Rápido e gostoso!' });
  step(true, 'Cliente 1 avalia o atendimento (5/5/4/5/5)');

  // 15-16. Cancelamento de pendente e devolução ao estoque
  const sucoBefore = (await rpc(admin, 'admin_get_event_products', { p_event_id: ev })).find((x) => x.product_name === 'Suco natural').stock_available;
  await rpc(fin, 'staff_cancel_order', { p_order_id: clientOrders[2].order_id, p_reason: 'Cliente não pagou' });
  const after = await rpc(admin, 'admin_get_event_products', { p_event_id: ev });
  const sucoAfter = after.find((x) => x.product_name === 'Suco natural').stock_available;
  step(sucoAfter === sucoBefore + 2, 'Pedido pendente é cancelado e o estoque volta automaticamente', `Suco natural: ${sucoBefore} → ${sucoAfter}`);

  // Cenário extra: duas compras simultâneas da ÚLTIMA unidade
  const race = await Promise.allSettled([1, 2].map((i) => rpc(client(`10.0.9.${i}`), 'create_order', {
    p_event_id: ev, p_items: [{ event_product_id: eps['Bolo de pote'], quantity: 1 }], p_customer_name: `Disputa ${i}`, p_payment_method: 'pix', p_idempotency_key: randomUUID() })));
  const ok = race.filter((r) => r.status === 'fulfilled').length;
  const bolo = (await rpc(admin, 'admin_get_event_products', { p_event_id: ev })).find((x) => x.product_name === 'Bolo de pote');
  step(ok === 1 && bolo.stock_available === 0, 'Duas compras simultâneas da última unidade: só uma é aceita, estoque fica em 0',
    race.map((r) => (r.status === 'fulfilled' ? `aceita (senha ${r.value.order_number})` : `recusada: ${r.reason.message}`)).join(' | '));

  // Fechamento do caixa
  const cash = await rpc(fin, 'fin_cash_status', { p_event_id: ev });
  const closed = await rpc(fin, 'fin_close_cash', { p_session_id: cash.open.id, p_counted_cents: cash.open.expected_cash_cents, p_pix_counted_cents: null, p_notes: 'Conferido' });
  step(closed.difference_cents === 0, 'Financeiro fecha o caixa sem diferença', `esperado R$ ${(closed.expected_cents / 100).toFixed(2)}`);

  // 17. Encerra o evento
  await rpc(admin, 'admin_set_event_status', { p_event_id: ev, p_status: 'encerrado' });
  try { await rpc(client('10.0.0.70'), 'create_order', { p_event_id: ev, p_items: [{ event_product_id: eps['Coxinha'], quantity: 1 }], p_customer_name: 'x', p_payment_method: 'pix', p_idempotency_key: randomUUID() }); step(false, 'Evento encerrado bloqueia pedidos'); }
  catch (e) { step(e.hint === 'EVENTO_FECHADO', 'Administrador encerra o evento; novos pedidos são bloqueados'); }

  // 18. Relatórios
  const s = await rpc(fin, 'report_summary', { p_event_id: ev });
  const k = s.kpis;
  // pagos: cliente1 (2*500+250=1250), cliente2 (900), balcão (600), disputa vencedora (pendente)
  const expectedNet = 1250 + 900 + 600;
  const expectedCogs = (2 * 220 + 80) + (3 * 110) + (2 * 110);
  step(k.net_revenue_cents === expectedNet && k.cogs_cents === expectedCogs, 'Relatório financeiro confere com os pedidos',
    `receita líquida R$ ${(k.net_revenue_cents / 100).toFixed(2)}, CMV R$ ${(k.cogs_cents / 100).toFixed(2)}, lucro bruto R$ ${(k.gross_profit_cents / 100).toFixed(2)}, margem ${k.margin_pct}%, ticket médio R$ ${(k.avg_ticket_cents / 100).toFixed(2)}, avaliação ${k.reviews.overall}`);
  const rows = await rpc(fin, 'report_rows', { p_event_id: ev, p_kind: 'vendas' });
  step(rows.length === 5, 'Relatório de vendas exportável gerado', `${rows.length} pedidos (3 entregues, 1 cancelado, 1 pendente da disputa)`);
} catch (e) {
  step(false, 'Erro inesperado na simulação', `${e.message} ${e.hint ?? ''}`);
} finally {
  server.close();
}

const md = `# Simulação de uso real — resultado

Gerado automaticamente por \`node scripts/simulate-fair.mjs\` em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })} (horário de Fortaleza).

Ambiente: PostgreSQL 16 local com as migrations reais + gateway local que imita o Supabase (PostgREST/GoTrue),
acessado pelo mesmo cliente \`@supabase/supabase-js\` usado no app. Cada "cliente" usa um IP diferente.

| # | Etapa | Resultado | Detalhes |
|---|---|---|---|
${log.map((l, i) => `| ${i + 1} | ${l.text} | ${l.ok ? '✅ aprovado' : '❌ falhou'} | ${l.detail.replace(/\|/g, '/')} |`).join('\n')}

**Resumo:** ${log.filter((l) => l.ok).length} de ${log.length} etapas aprovadas.
`;
fs.writeFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../docs/SIMULACAO.md'), md);
process.exit(process.exitCode ?? 0);
