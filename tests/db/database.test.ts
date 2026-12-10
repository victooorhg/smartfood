/**
 * Testes de integração com PostgreSQL REAL (migrations do Supabase + shim local).
 * Cada chamada roda com o papel anon/authenticated e o JWT do usuário, como no PostgREST.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, demoEvent, eventProducts, expectError, setupDb, sql, sqlAs, teardownDb, uuid } from './helpers';

let EV: string;
let EP: Awaited<ReturnType<typeof eventProducts>>;
const byName = (n: string) => EP.find((p) => p.name === n)!;

beforeAll(async () => {
  await setupDb(true);
  EV = await demoEvent();
  EP = await eventProducts(EV);
}, 60_000);
afterAll(teardownDb);

async function newOrder(items: { name: string; q: number }[], extra: Record<string, unknown> = {}, ip?: string) {
  return call('anon', 'create_order', {
    p_event_id: EV,
    p_items: items.map((i) => ({ event_product_id: byName(i.name).id, quantity: i.q })),
    p_customer_name: 'Cliente Teste', p_payment_method: 'pix', p_notes: '', p_idempotency_key: uuid(), ...extra,
  }, { ip });
}
const stockOf = async (name: string) => (await sql(`select stock_available from event_products where id = $1`, [byName(name).id]))[0].stock_available;

describe('Cardápio público', () => {
  it('anon acessa o cardápio do evento aberto (teste 1)', async () => {
    const m = await call('anon', 'get_public_menu', { p_slug: 'demonstracao' });
    expect(m.event.name).toBe('Demonstração SmartFood');
    expect(m.products).toHaveLength(8);
    expect(m.products[0]).not.toHaveProperty('cost_cents');
    expect(JSON.stringify(m)).not.toMatch(/cost/);
  });
});

describe('Criação de pedidos', () => {
  it('cria pedido com preço do banco, numeração e baixa de estoque (testes 5, 6, 7)', async () => {
    const before = await stockOf('Coxinha');
    const r = await newOrder([{ name: 'Coxinha', q: 2 }, { name: 'Brigadeiro', q: 3 }]);
    expect(r.order_number).toBe(1);
    expect(r.total_cents).toBe(2 * 300 + 3 * 200);
    expect(r.tracking_code).toHaveLength(24);
    expect(await stockOf('Coxinha')).toBe(before - 2);
    const [o] = await sql(`select * from orders where id = $1`, [r.order_id]);
    expect(o.cost_total_cents).toBe(2 * 110 + 3 * 50);
    const mv = await sql(`select * from inventory_movements where order_id = $1`, [r.order_id]);
    expect(mv).toHaveLength(2);
  });

  it('ignora preço enviado pelo navegador (teste 23)', async () => {
    const r = await call('anon', 'create_order', {
      p_event_id: EV, p_customer_name: 'Hacker', p_payment_method: 'pix', p_idempotency_key: uuid(),
      p_items: [{ event_product_id: byName('Mini-hambúrguer').id, quantity: 1, price_cents: 1, unit_price_cents: 1 }],
    });
    expect(r.total_cents).toBe(500);
  });

  it('rejeita quantidade negativa, zero e acima do limite', async () => {
    await expectError(newOrder([{ name: 'Coxinha', q: -1 }]), 'DADOS_INVALIDOS');
    await expectError(newOrder([{ name: 'Coxinha', q: 0 }]), 'DADOS_INVALIDOS');
    await expectError(newOrder([{ name: 'Coxinha', q: 11 }]), 'LIMITE_ITENS');
  });

  it('reenvio com a mesma chave de idempotência não duplica (teste 26)', async () => {
    const key = uuid();
    const args = { p_event_id: EV, p_customer_name: 'Dup', p_payment_method: 'dinheiro', p_idempotency_key: key,
      p_items: [{ event_product_id: byName('Brownie').id, quantity: 1 }] };
    const before = await stockOf('Brownie');
    const [a, b] = await Promise.all([call('anon', 'create_order', args, { ip: '10.9.9.1' }), call('anon', 'create_order', args, { ip: '10.9.9.1' })]);
    const c = await call('anon', 'create_order', args, { ip: '10.9.9.1' });
    expect(a.order_id).toBe(b.order_id);
    expect(c.order_id).toBe(a.order_id);
    expect(c.replay).toBe(true);
    expect(await stockOf('Brownie')).toBe(before - 1);
    expect((await sql(`select count(*)::int n from orders where idempotency_key = $1`, [key]))[0].n).toBe(1);
  });

  it('numeração única com pedidos simultâneos', async () => {
    const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => newOrder([{ name: 'Brigadeiro', q: 1 }], {}, `10.1.0.${i}`)));
    const nums = rs.map((r) => r.order_number);
    expect(new Set(nums).size).toBe(12);
  });

  it('duas compras simultâneas da última unidade: só uma passa e o estoque não fica negativo (teste 27)', async () => {
    const id = byName('Refrigerante').id;
    await sql(`update event_products set stock_available = 1 where id = $1`, [id]);
    const tries = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => newOrder([{ name: 'Refrigerante', q: 1 }], {}, `10.2.0.${i}`)));
    const ok = tries.filter((t) => t.status === 'fulfilled');
    const fail = tries.filter((t) => t.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(fail.every((f) => f.reason.hint === 'ESTOQUE_INSUFICIENTE')).toBe(true);
    expect(await stockOf('Refrigerante')).toBe(0);
    const m = await call('anon', 'get_public_menu', { p_slug: 'demonstracao' });
    expect(m.products.find((p: any) => p.name === 'Refrigerante').available).toBe(false);
    await expectError(newOrder([{ name: 'Refrigerante', q: 1 }]), 'ESTOQUE_INSUFICIENTE');
  });

  it('limita pedidos em sequência do mesmo cliente e do evento', async () => {
    await sql('update public.settings set max_orders_per_minute = 1000');
    for (let i = 0; i < 15; i++) await newOrder([{ name: 'Brigadeiro', q: 1 }], {}, '10.3.3.3');
    await expectError(newOrder([{ name: 'Brigadeiro', q: 1 }], {}, '10.3.3.3'), 'LIMITE_PEDIDOS');
    // limite do evento inteiro (configurável): outro IP também é barrado quando o evento atinge o teto
    await sql('update public.settings set max_orders_per_minute = 1');
    await expectError(newOrder([{ name: 'Brigadeiro', q: 1 }], {}, '10.4.4.4'), 'LIMITE_PEDIDOS');
    await sql('update public.settings set max_orders_per_minute = 1000');
  });

  it('evento pausado não recebe pedidos online, mas aceita balcão (teste 20 parcial)', async () => {
    await call('admin', 'admin_set_event_status', { p_event_id: EV, p_status: 'pausado' });
    await expectError(newOrder([{ name: 'Coxinha', q: 1 }]), 'EVENTO_FECHADO');
    const r = await call('atendimento', 'staff_create_counter_order', {
      p_event_id: EV, p_items: [{ event_product_id: byName('Coxinha').id, quantity: 1 }], p_customer_name: '',
      p_payment_method: 'dinheiro', p_mark_paid: true, p_received_cents: 500, p_idempotency_key: uuid() });
    expect(r.status).toBe('confirmado');
    expect(r.payment_status).toBe('confirmado');
    const [p] = await sql(`select * from payments where order_id = $1`, [r.order_id]);
    expect(p.change_cents).toBe(200);
    await call('admin', 'admin_set_event_status', { p_event_id: EV, p_status: 'aberto' });
  });
});

describe('Acompanhamento e privacidade', () => {
  it('código secreto mostra só o próprio pedido; número não dá acesso (teste 24)', async () => {
    const r = await newOrder([{ name: 'Coxinha', q: 1 }], {}, '10.4.0.1');
    const s = await call('anon', 'get_order_status', { p_code: r.tracking_code });
    expect(s.order_number).toBe(r.order_number);
    expect(s.pix).toBeTruthy();
    expect(await call('anon', 'get_order_status', { p_code: String(r.order_number) })).toBeNull();
    expect(await call('anon', 'get_order_status', { p_code: 'A'.repeat(24) })).toBeNull();
    expect(JSON.stringify(s)).not.toMatch(/tracking_code|client_hash|cost/);
  });

  it('anon não lê tabelas diretamente (RLS / privilégios)', async () => {
    for (const t of ['orders', 'order_items', 'payments', 'profiles', 'user_roles', 'settings', 'expenses', 'audit_logs', 'event_products', 'customer_reviews']) {
      await expectError(sqlAs('anon', `select * from public.${t} limit 1`), '42501');
    }
    await expectError(sqlAs('anon', `insert into public.orders(event_id) values (gen_random_uuid())`), '42501');
    await expectError(sqlAs('anon', `update public.event_products set stock_available = 999`), '42501');
  });

  it('usuário logado sem perfil não vê pedidos e não chama funções da equipe (teste 25)', async () => {
    expect(await sqlAs('semperfil', `select * from public.orders`)).toHaveLength(0);
    await expectError(call('semperfil', 'staff_list_orders', { p_event_id: EV }), 'ACESSO_NEGADO');
    await expectError(call('anon', 'staff_list_orders', { p_event_id: EV }), '42501');
    await expectError(call('anon', 'admin_save_product', { p: { name: 'x', default_price_cents: 1 } }), '42501');
    await expectError(call('anon', 'bootstrap_first_admin', { p_email: 'x@y.z' }), '42501');
    await expectError(call('admin', 'bootstrap_first_admin', { p_email: 'x@y.z' }), '42501');
    await expectError(call('anon', '_seed_demo'), '42501');
    expect((await sqlAs('preparo', `select count(*)::int n from public.orders`))[0].n).toBeGreaterThan(0);
  });

  it('perfis: preparo não confirma pagamento nem vê valores; atendimento não altera produtos (teste 16)', async () => {
    const r = await newOrder([{ name: 'Coxinha', q: 1 }], {}, '10.5.0.1');
    await expectError(call('preparo', 'staff_confirm_payment', { p_order_id: r.order_id }), 'ACESSO_NEGADO');
    await expectError(call('atendimento', 'staff_confirm_payment', { p_order_id: r.order_id }), 'ACESSO_NEGADO');
    await expectError(call('atendimento', 'admin_save_product', { p: { name: 'X', default_price_cents: 1 } }), 'ACESSO_NEGADO');
    await expectError(call('financeiro', 'admin_set_user_access', { p_user_id: r.order_id, p_full_name: 'x', p_roles: ['admin'], p_active: true }), 'ACESSO_NEGADO');
    await expectError(call('preparo', 'report_summary', { p_event_id: EV }), 'ACESSO_NEGADO');
    const list = await call('preparo', 'staff_list_orders', { p_event_id: EV });
    expect(list[0].total_cents).toBeNull();
    // pedido não pago não entra no preparo
    await expectError(call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'em_preparacao' }), 'TRANSICAO_INVALIDA');
  });
});

describe('Fluxo completo do pedido', () => {
  it('pagamento → preparo → pronto → painel → entrega → avaliação (testes 9, 10, 11, 18)', async () => {
    const r = await newOrder([{ name: 'Mini-hambúrguer', q: 1 }], {}, '10.6.0.1');
    await expectError(call('anon', 'submit_review', { p_code: r.tracking_code, p_quality: 5, p_service: 5, p_speed: 5, p_digital: 5, p_overall: 5 }), 'AVALIACAO_INDISPONIVEL');
    await call('financeiro', 'staff_confirm_payment', { p_order_id: r.order_id });
    await expectError(call('financeiro', 'staff_confirm_payment', { p_order_id: r.order_id }), 'JA_PAGO');
    expect((await sql(`select count(*)::int n from payments where order_id = $1`, [r.order_id]))[0].n).toBe(1);

    let board = await call('anon', 'get_public_board', { p_slug: 'demonstracao' });
    expect(board.preparing).toContain(r.order_number);
    expect(JSON.stringify(board)).not.toMatch(/Cliente|total|cents/);

    await call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'em_preparacao' });
    await expectError(call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'entregue' }), 'ACESSO_NEGADO');
    await call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'pronto' });
    board = await call('anon', 'get_public_board', { p_slug: 'demonstracao' });
    expect(board.ready.map((x: any) => x.n)).toContain(r.order_number);
    await call('atendimento', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'entregue' });
    await expectError(call('atendimento', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'pronto' }), /ACESSO_NEGADO|TRANSICAO_INVALIDA/);

    const s = await call('anon', 'get_order_status', { p_code: r.tracking_code });
    expect(s.status).toBe('entregue');
    expect(s.pix).toBeNull();
    await call('anon', 'submit_review', { p_code: r.tracking_code, p_quality: 5, p_service: 4, p_speed: 3, p_digital: 5, p_overall: 4, p_comment: 'Muito bom\u0007!' });
    await expectError(call('anon', 'submit_review', { p_code: r.tracking_code, p_quality: 5, p_service: 5, p_speed: 5, p_digital: 5, p_overall: 5 }), 'JA_AVALIADO');
    const [rev] = await sql(`select * from customer_reviews where order_id = $1`, [r.order_id]);
    expect(rev.comment).toBe('Muito bom !');
  });

  it('entrega exige pagamento confirmado mesmo com preparo autorizado', async () => {
    const r = await newOrder([{ name: 'Coxinha', q: 1 }], {}, '10.6.0.2');
    await expectError(call('financeiro', 'staff_authorize_unpaid_prep', { p_order_id: r.order_id, p_reason: 'professor' }), 'ACESSO_NEGADO');
    await call('admin', 'staff_authorize_unpaid_prep', { p_order_id: r.order_id, p_reason: 'Pedido do professor, paga depois' });
    await call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'em_preparacao' });
    await call('preparo', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'pronto' });
    await expectError(call('atendimento', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'entregue' }), 'PAGAMENTO_PENDENTE');
    await call('financeiro', 'staff_confirm_payment', { p_order_id: r.order_id });
    await call('atendimento', 'staff_advance_order', { p_order_id: r.order_id, p_to: 'entregue' });
    const logs = await sql(`select * from audit_logs where action = 'pedido.preparo_sem_pagamento' and entity_id = $1`, [r.order_id]);
    expect(logs).toHaveLength(1);
  });
});

describe('Cancelamento e estoque', () => {
  it('cancelar pendente devolve o estoque uma única vez (testes 12, 13)', async () => {
    const before = await stockOf('Brownie');
    const r = await newOrder([{ name: 'Brownie', q: 2 }], {}, '10.7.0.1');
    expect(await stockOf('Brownie')).toBe(before - 2);
    await expectError(call('preparo', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: 'teste' }), 'ACESSO_NEGADO');
    await expectError(call('atendimento', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: '' }), 'DADOS_INVALIDOS');
    const res = await Promise.allSettled([
      call('atendimento', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: 'Cliente desistiu' }),
      call('financeiro', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: 'Cliente desistiu' }),
    ]);
    expect(res.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf('Brownie')).toBe(before);
    const mv = await sql(`select * from inventory_movements where order_id = $1 and kind = 'devolucao'`, [r.order_id]);
    expect(mv).toHaveLength(1);
    expect((await call('anon', 'get_order_status', { p_code: r.tracking_code })).status).toBe('cancelado');
  });

  it('cancelar pedido pago registra estorno (só financeiro) e não conta como receita', async () => {
    const r = await newOrder([{ name: 'Suco natural', q: 2 }], {}, '10.7.0.2');
    await call('financeiro', 'staff_confirm_payment', { p_order_id: r.order_id });
    await expectError(call('atendimento', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: 'Erro' }), 'ACESSO_NEGADO');
    const before = await stockOf('Suco natural');
    const c = await call('financeiro', 'staff_cancel_order', { p_order_id: r.order_id, p_reason: 'Produto errado' });
    expect(c.refund).toBe(true);
    expect(await stockOf('Suco natural')).toBe(before + 2);
    const ps = await sql(`select kind, amount_cents from payments where order_id = $1 order by kind`, [r.order_id]);
    expect(ps).toEqual([{ kind: 'estorno', amount_cents: 500 }, { kind: 'pagamento', amount_cents: 500 }]);
  });

  it('reserva não paga expira e libera estoque', async () => {
    await sql(`update events set reservation_expiry_minutes = 5 where id = $1`, [EV]);
    const before = await stockOf('Cachorro-quente');
    const r = await newOrder([{ name: 'Cachorro-quente', q: 3 }], {}, '10.8.0.1');
    await sql(`update orders set expires_at = now() - interval '1 second' where id = $1`, [r.order_id]);
    await call('anon', 'get_public_menu', { p_slug: 'demonstracao' });
    expect(await stockOf('Cachorro-quente')).toBe(before);
    const s = await call('anon', 'get_order_status', { p_code: r.tracking_code });
    expect(s.status).toBe('cancelado');
    await sql(`update events set reservation_expiry_minutes = null where id = $1`, [EV]);
  });

  it('reposição e ajuste de estoque: idempotentes, com justificativa e sem negativo', async () => {
    const ep = byName('Coxinha').id; const before = await stockOf('Coxinha');
    const key = uuid();
    await call('admin', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: 10, p_kind: 'reposicao', p_reason: 'Chegou mais', p_idempotency_key: key });
    const again = await call('admin', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: 10, p_kind: 'reposicao', p_reason: 'Chegou mais', p_idempotency_key: key });
    expect(again.replay).toBe(true);
    expect(await stockOf('Coxinha')).toBe(before + 10);
    await expectError(call('admin', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: -2, p_kind: 'ajuste', p_reason: '', p_idempotency_key: uuid() }), 'DADOS_INVALIDOS');
    await expectError(call('admin', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: -9999, p_kind: 'ajuste', p_reason: 'quebra', p_idempotency_key: uuid() }), 'ESTOQUE_NEGATIVO');
    await call('admin', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: -2, p_kind: 'ajuste', p_reason: 'Caíram no chão', p_idempotency_key: uuid() });
    expect(await stockOf('Coxinha')).toBe(before + 8);
    await expectError(call('financeiro', 'admin_adjust_stock', { p_event_product_id: ep, p_delta: 1, p_kind: 'reposicao', p_reason: '', p_idempotency_key: uuid() }), 'ACESSO_NEGADO');
  });

  it('constraint impede estoque negativo mesmo por SQL direto', async () => {
    await expectError(sql(`update event_products set stock_available = -1 where id = $1`, [byName('Coxinha').id]), '23514');
  });
});

describe('Produtos, eventos e isolamento', () => {
  let EV2: string;
  it('cadastra e edita produto; preço congelado nas vendas antigas (teste 14)', async () => {
    const cats = (await call('admin', 'admin_list_catalog')).categories;
    const pid = await call('admin', 'admin_save_product', { p: { name: 'Pipoca', description: 'Doce', category_id: cats[0].id, default_price_cents: 250, default_cost_cents: 60 } });
    const epId = await call('admin', 'admin_save_event_product', { p: { event_id: EV, product_id: pid, price_cents: 250, cost_cents: 60, stock_initial: 10, stock_min: 2 } });
    EP = await eventProducts(EV);
    const r = await newOrder([{ name: 'Pipoca', q: 2 }], {}, '10.9.0.1');
    await call('admin', 'admin_save_event_product', { p: { id: epId, event_id: EV, product_id: pid, price_cents: 400, cost_cents: 90, promo_price_cents: 350 } });
    await call('admin', 'admin_save_product', { p: { id: pid, name: 'Pipoca Gourmet', category_id: cats[0].id, default_price_cents: 400, default_cost_cents: 90 } });
    const [it] = await sql(`select * from order_items where order_id = $1`, [r.order_id]);
    expect(it.unit_price_cents).toBe(250);
    expect(it.unit_cost_cents).toBe(60);
    expect(it.product_name).toBe('Pipoca');
    EP = await eventProducts(EV);
    const r2 = await newOrder([{ name: 'Pipoca Gourmet', q: 1 }], {}, '10.9.0.2');
    const [o2] = await sql(`select subtotal_cents, discount_cents, total_cents from orders where id = $1`, [r2.order_id]);
    expect(o2).toEqual({ subtotal_cents: 400, discount_cents: 50, total_cents: 350 });
    await expectError(sql(`delete from order_items where order_id = $1`, [r.order_id]), /P0001|23503/);
    await expectError(call('admin', 'admin_save_event_product', { p: { id: epId, event_id: EV, product_id: pid, price_cents: 400, promo_price_cents: 500 } }), 'DADOS_INVALIDOS');
  });

  it('cria, duplica e encerra eventos; dados isolados (testes 19, 30)', async () => {
    EV2 = await call('admin', 'admin_duplicate_event', { p_source: EV, p_name: 'Feira JEPP 2026', p_slug: 'feira-jepp-2026', p_copy_stock: true });
    const eps2 = await eventProducts(EV2);
    expect(eps2.length).toBe(EP.length);
    await expectError(call('anon', 'create_order', { p_event_id: EV2, p_items: [{ event_product_id: eps2[0].id, quantity: 1 }], p_customer_name: 'x', p_payment_method: 'pix', p_idempotency_key: uuid() }), 'EVENTO_FECHADO');
    await call('admin', 'admin_set_event_status', { p_event_id: EV2, p_status: 'aberto' });
    // produto de outro evento não pode ser comprado neste
    await expectError(call('anon', 'create_order', { p_event_id: EV2, p_items: [{ event_product_id: EP[0].id, quantity: 1 }], p_customer_name: 'x', p_payment_method: 'pix', p_idempotency_key: uuid() }, { ip: '10.10.0.1' }), 'PRODUTO_INDISPONIVEL');
    const r = await call('anon', 'create_order', { p_event_id: EV2, p_items: [{ event_product_id: eps2[0].id, quantity: 1 }], p_customer_name: 'x', p_payment_method: 'pix', p_idempotency_key: uuid() }, { ip: '10.10.0.2' });
    expect(r.order_number).toBe(1);
    await call('financeiro', 'staff_confirm_payment', { p_order_id: r.order_id });
    const s2 = await call('financeiro', 'report_summary', { p_event_id: EV2 });
    expect(s2.kpis.total_orders).toBe(1);
    expect(s2.kpis.net_revenue_cents).toBe(eps2[0].price_cents);
    const s1 = await call('financeiro', 'report_summary', { p_event_id: EV });
    expect(s1.kpis.total_orders).toBeGreaterThan(10);
    // principal passa a ser o evento real ao abrir
    const menu = await call('anon', 'get_public_menu', {});
    expect(menu.event.slug).toBe('feira-jepp-2026');
    const st = await call('admin', 'admin_set_event_status', { p_event_id: EV2, p_status: 'encerrado' });
    expect(st.status).toBe('encerrado');
    await expectError(call('anon', 'create_order', { p_event_id: EV2, p_items: [{ event_product_id: eps2[0].id, quantity: 1 }], p_customer_name: 'x', p_payment_method: 'pix', p_idempotency_key: uuid() }, { ip: '10.10.0.3' }), 'EVENTO_FECHADO');
    expect((await sql(`select count(*)::int n from orders where event_id = $1`, [EV2]))[0].n).toBe(1);
    await expectError(call('admin', 'admin_set_event_status', { p_event_id: EV2, p_status: 'aberto' }), 'TRANSICAO_INVALIDA');
  });
});

describe('Financeiro', () => {
  it('fórmulas de receita, CMV, lucro, despesas, margem e caixa (teste 29)', async () => {
    const ev = await call('admin', 'admin_save_event', { p: { name: 'Teste Financeiro', slug: 'teste-fin' } });
    const pid = (await sql(`select id from products where name = 'Coxinha'`))[0].id;
    const pid2 = (await sql(`select id from products where name = 'Brigadeiro'`))[0].id;
    const ep1 = await call('admin', 'admin_save_event_product', { p: { event_id: ev, product_id: pid, price_cents: 300, cost_cents: 100, stock_initial: 50 } });
    const ep2 = await call('admin', 'admin_save_event_product', { p: { event_id: ev, product_id: pid2, price_cents: 200, cost_cents: 50, stock_initial: 50 } });
    await call('admin', 'admin_set_event_status', { p_event_id: ev, p_status: 'aberto' });
    const cash = await call('financeiro', 'fin_open_cash', { p_event_id: ev, p_opening_cents: 5000 });
    await expectError(call('financeiro', 'fin_open_cash', { p_event_id: ev, p_opening_cents: 0 }), 'CAIXA_JA_ABERTO');
    const mk = (items: [string, number][], method: string, ip: string) => call('anon', 'create_order', {
      p_event_id: ev, p_items: items.map(([id, q]) => ({ event_product_id: id, quantity: q })), p_customer_name: 'F',
      p_payment_method: method, p_idempotency_key: uuid() }, { ip });
    const a = await mk([[ep1, 2], [ep2, 1]], 'dinheiro', '10.20.0.1'); // 800, custo 250
    const b = await mk([[ep1, 1]], 'pix', '10.20.0.2');                 // 300, custo 100
    const c = await mk([[ep2, 3]], 'dinheiro', '10.20.0.3');            // 600, custo 150 — será estornado
    const d = await mk([[ep2, 1]], 'pix', '10.20.0.4');                 // 200 pendente
    const e = await mk([[ep1, 1]], 'pix', '10.20.0.5');                 // 300 cancelado sem pagar
    await call('financeiro', 'staff_confirm_payment', { p_order_id: a.order_id, p_received_cents: 1000 });
    await call('financeiro', 'staff_confirm_payment', { p_order_id: b.order_id });
    await call('financeiro', 'staff_confirm_payment', { p_order_id: c.order_id, p_received_cents: 600 });
    await call('financeiro', 'staff_cancel_order', { p_order_id: c.order_id, p_reason: 'Desistiu' });
    await call('atendimento', 'staff_cancel_order', { p_order_id: e.order_id, p_reason: 'Desistiu' });
    const k1 = uuid();
    await call('financeiro', 'fin_add_expense', { p_event_id: ev, p_description: 'Guardanapos', p_category: 'embalagens', p_amount_cents: 150, p_is_investment: false, p_paid_with_cash: true, p_idempotency_key: k1 });
    await call('financeiro', 'fin_add_expense', { p_event_id: ev, p_description: 'Guardanapos', p_category: 'embalagens', p_amount_cents: 150, p_is_investment: false, p_paid_with_cash: true, p_idempotency_key: k1 });
    await call('financeiro', 'fin_add_expense', { p_event_id: ev, p_description: 'Compra de ingredientes', p_category: 'insumos', p_amount_cents: 4000, p_is_investment: true, p_paid_with_cash: false, p_idempotency_key: uuid() });
    const x = await call('financeiro', 'fin_add_expense', { p_event_id: ev, p_description: 'Errada', p_category: 'outros', p_amount_cents: 999, p_is_investment: false, p_paid_with_cash: false, p_idempotency_key: uuid() });
    await call('financeiro', 'fin_void_expense', { p_expense_id: x, p_reason: 'Lançada por engano' });

    const s = await call('financeiro', 'report_summary', { p_event_id: ev });
    const k = s.kpis;
    expect(k.paid_cents).toBe(800 + 300 + 600);
    expect(k.refund_cents).toBe(600);
    expect(k.net_revenue_cents).toBe(1100);
    expect(k.cogs_cents).toBe(250 + 100);
    expect(k.gross_profit_cents).toBe(750);
    expect(k.expenses_cents).toBe(150);
    expect(k.investment_cents).toBe(4000);
    expect(k.result_cents).toBe(600);
    expect(Number(k.margin_pct)).toBeCloseTo(54.5, 1);
    expect(k.pending_cents).toBe(200);
    expect(k.paid_orders).toBe(2);
    expect(Number(k.avg_ticket_cents)).toBe(550);
    expect(k.by_status.cancelado).toBe(2);
    expect(k.by_status.aguardando_pagamento).toBe(1);
    expect(d.total_cents).toBe(200);

    const close = await call('financeiro', 'fin_close_cash', { p_session_id: cash, p_counted_cents: 6240 });
    // 5000 + 800 + 600 - 600 (estorno em dinheiro) - 150 (despesa do caixa) = 5650
    expect(close.expected_cents).toBe(5650);
    expect(close.difference_cents).toBe(590);

    const rows = await call('financeiro', 'report_rows', { p_event_id: ev, p_kind: 'vendas' });
    expect(rows).toHaveLength(5);
    await expectError(call('financeiro', 'report_rows', { p_event_id: ev, p_kind: 'estoque' }), 'ACESSO_NEGADO');
    const est = await call('admin', 'report_rows', { p_event_id: ev, p_kind: 'estoque' });
    expect(est.find((r: any) => r.Produto === 'Coxinha')['Disponível']).toBe(50 - 2 - 1 - 1 + 1);
  });
});

describe('Usuários', () => {
  it('admin gerencia perfis; não remove o próprio admin; anon não escala privilégio', async () => {
    const [u] = await sql(`select id from auth.users where email = 'semperfil@smartfood.local'`);
    await call('admin', 'admin_set_user_access', { p_user_id: u.id, p_full_name: 'Novo', p_roles: ['atendimento'], p_active: true });
    expect(await call('semperfil', 'current_user_roles')).toEqual(['atendimento']);
    await call('admin', 'admin_set_user_access', { p_user_id: u.id, p_full_name: 'Novo', p_roles: ['atendimento'], p_active: false });
    expect(await call('semperfil', 'current_user_roles')).toEqual([]);
    const [adm] = await sql(`select id from auth.users where email = 'admin@smartfood.local'`);
    await expectError(call('admin', 'admin_set_user_access', { p_user_id: adm.id, p_full_name: 'A', p_roles: ['financeiro'], p_active: true }), 'ACESSO_NEGADO');
    await expectError(sqlAs('semperfil', `insert into public.user_roles(user_id, role) values (auth.uid(), 'admin')`), '42501');
    const users = await call('admin', 'admin_list_users');
    expect(users.length).toBe(5);
  });

  it('funções privilegiadas usam search_path fixo', async () => {
    const rows = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows).toEqual([]);
  });

  it('nenhuma tabela pública sem RLS', async () => {
    const rows = await sql(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(rows).toEqual([]);
  });

  it('anon só executa as 5 funções públicas', async () => {
    const rows = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(['create_order', 'get_order_status', 'get_public_board', 'get_public_menu', 'submit_review']);
  });
});
