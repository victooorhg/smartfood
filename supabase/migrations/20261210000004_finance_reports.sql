-- =====================================================================
-- SmartFood — 0004: financeiro (caixa, despesas) e relatórios
-- Regras:
--   receita líquida  = pagamentos confirmados − estornos
--   CMV              = custo congelado dos itens de pedidos pagos (não estornados)
--   lucro bruto      = receita líquida − CMV
--   resultado        = lucro bruto − despesas adicionais (não anuladas, exceto "investimento")
--   "Investimento" (compra de mercadorias/insumos) é só informativo, pois o
--   custo das mercadorias vendidas já entra no CMV (evita contar duas vezes).
--   margem           = resultado ÷ receita líquida × 100 (se receita > 0)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Caixa
-- ---------------------------------------------------------------------
create or replace function public._cash_expected(p_session uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'opening_cents', s.opening_cents,
    'cash_in_cents', coalesce((select sum(p.amount_cents) from public.payments p where p.cash_session_id = s.id and p.kind = 'pagamento' and p.method = 'dinheiro'), 0),
    'cash_refund_cents', coalesce((select sum(p.amount_cents) from public.payments p where p.cash_session_id = s.id and p.kind = 'estorno' and p.method = 'dinheiro'), 0),
    'cash_expenses_cents', coalesce((select sum(x.amount_cents) from public.expenses x where x.event_id = s.event_id and x.paid_with_cash and not x.voided
                                     and x.created_at >= s.opened_at and x.created_at <= coalesce(s.closed_at, now())), 0),
    'pix_in_cents', coalesce((select sum(p.amount_cents) from public.payments p where p.cash_session_id = s.id and p.kind = 'pagamento' and p.method = 'pix'), 0),
    'pix_refund_cents', coalesce((select sum(p.amount_cents) from public.payments p where p.cash_session_id = s.id and p.kind = 'estorno' and p.method = 'pix'), 0))
  from public.cash_register_sessions s where s.id = p_session
$$;

create or replace function public.fin_cash_status(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_open public.cash_register_sessions; v_exp jsonb;
begin
  perform public._require_role(array['financeiro']);
  select * into v_open from public.cash_register_sessions where event_id = p_event_id and status = 'aberto';
  if found then v_exp := public._cash_expected(v_open.id); end if;
  return jsonb_build_object(
    'open', case when v_open.id is null then null else to_jsonb(v_open) || jsonb_build_object('totals', v_exp,
      'expected_cash_cents', (v_exp->>'opening_cents')::int + (v_exp->>'cash_in_cents')::int - (v_exp->>'cash_refund_cents')::int - (v_exp->>'cash_expenses_cents')::int) end,
    'history', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('opened_by_name', a.full_name, 'closed_by_name', b.full_name) order by s.opened_at desc)
       from public.cash_register_sessions s left join public.profiles a on a.id = s.opened_by left join public.profiles b on b.id = s.closed_by
       where s.event_id = p_event_id and s.status = 'fechado'), '[]'::jsonb));
end $$;

create or replace function public.fin_open_cash(p_event_id uuid, p_opening_cents integer, p_notes text default '') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_uid uuid;
begin
  v_uid := public._require_role(array['financeiro']);
  if p_opening_cents is null or p_opening_cents < 0 then perform public._fail('DADOS_INVALIDOS', 'Valor inicial inválido.'); end if;
  if exists(select 1 from public.events where id = p_event_id and status = 'encerrado') then
    perform public._fail('EVENTO_ENCERRADO', 'Evento encerrado.');
  end if;
  insert into public.cash_register_sessions(event_id, opened_by, opening_cents, notes)
    values (p_event_id, v_uid, p_opening_cents, public._clean(p_notes, 500)) returning id into v_id;
  perform public._audit('caixa.aberto', 'cash_register_sessions', v_id::text, p_event_id, jsonb_build_object('troco_inicial', p_opening_cents));
  return v_id;
exception when unique_violation then
  perform public._fail('CAIXA_JA_ABERTO', 'Já existe um caixa aberto para este evento.'); return null;
end $$;

create or replace function public.fin_close_cash(p_session_id uuid, p_counted_cents integer, p_pix_counted_cents integer default null, p_notes text default '')
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_s public.cash_register_sessions; v_exp jsonb; v_expected integer; v_uid uuid;
begin
  v_uid := public._require_role(array['financeiro']);
  select * into v_s from public.cash_register_sessions where id = p_session_id for update;
  if not found or v_s.status <> 'aberto' then perform public._fail('TRANSICAO_INVALIDA', 'Este caixa não está aberto.'); end if;
  if p_counted_cents is null or p_counted_cents < 0 then perform public._fail('DADOS_INVALIDOS', 'Informe o dinheiro contado.'); end if;
  v_exp := public._cash_expected(p_session_id);
  v_expected := (v_exp->>'opening_cents')::int + (v_exp->>'cash_in_cents')::int - (v_exp->>'cash_refund_cents')::int - (v_exp->>'cash_expenses_cents')::int;
  update public.cash_register_sessions set status = 'fechado', closed_at = now(), closed_by = v_uid,
      expected_cents = v_expected, counted_cents = p_counted_cents, pix_counted_cents = p_pix_counted_cents,
      difference_cents = p_counted_cents - v_expected,
      notes = left(trim(both from notes || case when coalesce(p_notes, '') <> '' then E'\n' || public._clean(p_notes, 300) else '' end), 500)
    where id = p_session_id;
  perform public._audit('caixa.fechado', 'cash_register_sessions', p_session_id::text, v_s.event_id,
    jsonb_build_object('esperado', v_expected, 'contado', p_counted_cents, 'diferenca', p_counted_cents - v_expected));
  return jsonb_build_object('expected_cents', v_expected, 'counted_cents', p_counted_cents, 'difference_cents', p_counted_cents - v_expected, 'totals', v_exp);
end $$;

-- ---------------------------------------------------------------------
-- Despesas
-- ---------------------------------------------------------------------
create or replace function public.fin_add_expense(p_event_id uuid, p_description text, p_category text, p_amount_cents integer,
  p_is_investment boolean, p_paid_with_cash boolean, p_idempotency_key uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._require_role(array['financeiro']);
  select id into v_id from public.expenses where idempotency_key = p_idempotency_key;
  if found then return v_id; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then perform public._fail('DADOS_INVALIDOS', 'Informe um valor maior que zero.'); end if;
  if char_length(public._clean(p_description, 200)) < 2 then perform public._fail('DADOS_INVALIDOS', 'Descreva a despesa.'); end if;
  insert into public.expenses(event_id, description, category, amount_cents, is_investment, paid_with_cash, idempotency_key, created_by)
    values (p_event_id, public._clean(p_description, 200), coalesce(p_category, 'outros'), p_amount_cents,
      coalesce(p_is_investment, false), coalesce(p_paid_with_cash, false), p_idempotency_key, auth.uid())
    returning id into v_id;
  perform public._audit('despesa.registrada', 'expenses', v_id::text, p_event_id, jsonb_build_object('valor', p_amount_cents, 'descricao', p_description));
  return v_id;
exception when check_violation then
  perform public._fail('DADOS_INVALIDOS', 'Categoria ou valor inválido.'); return null;
end $$;

create or replace function public.fin_void_expense(p_expense_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_e public.expenses;
begin
  perform public._require_role(array['financeiro']);
  select * into v_e from public.expenses where id = p_expense_id for update;
  if not found or v_e.voided then perform public._fail('TRANSICAO_INVALIDA', 'Despesa não encontrada ou já anulada.'); end if;
  if char_length(public._clean(p_reason, 200)) < 3 then perform public._fail('DADOS_INVALIDOS', 'Informe o motivo.'); end if;
  update public.expenses set voided = true, void_reason = public._clean(p_reason, 200) where id = p_expense_id;
  perform public._audit('despesa.anulada', 'expenses', p_expense_id::text, v_e.event_id, jsonb_build_object('motivo', p_reason));
end $$;

create or replace function public.fin_list(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['financeiro']);
  return jsonb_build_object(
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'method', p.method, 'amount_cents', p.amount_cents,
        'received_cents', p.received_cents, 'change_cents', p.change_cents, 'notes', p.notes, 'created_at', p.created_at,
        'order_number', o.order_number, 'by', pr.full_name) order by p.created_at desc)
      from public.payments p join public.orders o on o.id = p.order_id left join public.profiles pr on pr.id = p.created_by
      where p.event_id = p_event_id), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('by', pr.full_name) order by x.created_at desc)
      from public.expenses x left join public.profiles pr on pr.id = x.created_by where x.event_id = p_event_id), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Indicadores e gráficos
-- p_status filtra pedidos por status; p_category_id filtra métricas por item.
-- Período aplica-se a created_at dos pedidos/pagamentos/despesas.
-- ---------------------------------------------------------------------
create or replace function public.report_summary(p_event_id uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_category_id uuid default null, p_status text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_tz text; v_from timestamptz := coalesce(p_from, '-infinity'); v_to timestamptz := coalesce(p_to, 'infinity');
  v_paid integer; v_refund integer; v_net integer; v_cogs integer; v_exp integer; v_invest integer;
  v_gross integer; v_result integer; v_paid_count integer; v_items integer; r jsonb;
begin
  perform public._require_role(array['financeiro']);
  select timezone into v_tz from public.settings where id = 1;

  create temp table if not exists _rep_orders (id uuid primary key) on commit drop;
  truncate _rep_orders;
  insert into _rep_orders
    select o.id from public.orders o
    where o.event_id = p_event_id and o.created_at >= v_from and o.created_at < v_to
      and (p_status is null or o.status = p_status)
      and (p_category_id is null or exists(select 1 from public.order_items oi join public.products p on p.id = oi.product_id
                                           where oi.order_id = o.id and p.category_id = p_category_id));

  select coalesce(sum(p.amount_cents) filter (where p.kind = 'pagamento'), 0),
         coalesce(sum(p.amount_cents) filter (where p.kind = 'estorno'), 0)
    into v_paid, v_refund
    from public.payments p join _rep_orders ro on ro.id = p.order_id;
  v_net := v_paid - v_refund;

  select coalesce(sum(oi.unit_cost_cents * oi.quantity), 0), coalesce(sum(oi.quantity), 0)
    into v_cogs, v_items
    from public.order_items oi join public.orders o on o.id = oi.order_id join _rep_orders ro on ro.id = o.id
    join public.products p on p.id = oi.product_id
    where o.payment_status = 'confirmado' and (p_category_id is null or p.category_id = p_category_id);

  select coalesce(sum(amount_cents) filter (where not is_investment), 0), coalesce(sum(amount_cents) filter (where is_investment), 0)
    into v_exp, v_invest
    from public.expenses where event_id = p_event_id and not voided and created_at >= v_from and created_at < v_to;

  select count(*) into v_paid_count from public.orders o join _rep_orders ro on ro.id = o.id where o.payment_status = 'confirmado';

  -- Quando há filtro por categoria, receita = itens da categoria (pedidos pagos)
  if p_category_id is not null then
    select coalesce(sum(oi.line_total_cents), 0) into v_net
      from public.order_items oi join public.orders o on o.id = oi.order_id join _rep_orders ro on ro.id = o.id
      join public.products p on p.id = oi.product_id
      where o.payment_status = 'confirmado' and p.category_id = p_category_id;
    v_paid := v_net; v_refund := 0;
  end if;

  v_gross := v_net - v_cogs;
  -- Investimento (compra de mercadorias) é informativo: o custo do que foi vendido já está no CMV.
  v_result := v_gross - v_exp;

  r := jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name) from public.categories c), '[]'::jsonb),
    'kpis', jsonb_build_object(
      'total_orders', (select count(*) from _rep_orders),
      'by_status', (select jsonb_object_agg(s, coalesce(c, 0)) from (
          select s, (select count(*) from public.orders o join _rep_orders ro on ro.id = o.id where o.status = s) c
          from unnest(array['aguardando_pagamento','confirmado','em_preparacao','pronto','entregue','cancelado']) s) t),
      'paid_cents', v_paid, 'refund_cents', v_refund, 'net_revenue_cents', v_net,
      'pending_cents', (select coalesce(sum(o.total_cents), 0) from public.orders o join _rep_orders ro on ro.id = o.id
                        where o.payment_status = 'pendente' and o.status <> 'cancelado'),
      'cogs_cents', v_cogs, 'expenses_cents', v_exp, 'investment_cents', v_invest,
      'gross_profit_cents', v_gross, 'result_cents', v_result,
      'margin_pct', case when v_net > 0 then round(v_result::numeric * 100 / v_net, 1) end,
      'gross_margin_pct', case when v_net > 0 then round(v_gross::numeric * 100 / v_net, 1) end,
      'avg_ticket_cents', case when v_paid_count > 0 then round(v_net::numeric / v_paid_count) end,
      'paid_orders', v_paid_count, 'items_sold', v_items,
      'avg_prep_seconds', (select round(extract(epoch from avg(o.ready_at - coalesce(o.preparing_at, o.paid_at, o.created_at))))
                           from public.orders o join _rep_orders ro on ro.id = o.id where o.ready_at is not null),
      'avg_wait_seconds', (select round(extract(epoch from avg(o.ready_at - coalesce(o.paid_at, o.created_at))))
                           from public.orders o join _rep_orders ro on ro.id = o.id where o.ready_at is not null),
      'reviews', (select jsonb_build_object('count', count(*), 'overall', round(avg(overall), 2), 'quality', round(avg(quality), 2),
                    'service', round(avg(service), 2), 'speed', round(avg(speed), 2), 'digital', round(avg(digital), 2))
                  from public.customer_reviews cr join _rep_orders ro on ro.id = cr.order_id)
    ),
    'low_stock', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'stock_available', ep.stock_available, 'stock_min', ep.stock_min) order by ep.stock_available)
        from public.event_products ep join public.products p on p.id = ep.product_id
        where ep.event_id = p_event_id and ep.is_visible and ep.stock_available <= ep.stock_min), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(x order by (x->>'quantity')::int desc) from (
        select jsonb_build_object('name', oi.product_name, 'quantity', sum(oi.quantity), 'revenue_cents', sum(oi.line_total_cents),
          'cost_cents', sum(oi.unit_cost_cents * oi.quantity)) x
        from public.order_items oi join public.orders o on o.id = oi.order_id join _rep_orders ro on ro.id = o.id
        join public.products p on p.id = oi.product_id
        where o.payment_status = 'confirmado' and (p_category_id is null or p.category_id = p_category_id)
        group by oi.product_name order by sum(oi.quantity) desc limit 15) t), '[]'::jsonb),
    'by_category', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('name', coalesce(nullif(oi.category_name, ''), 'Sem categoria'),
          'quantity', sum(oi.quantity), 'revenue_cents', sum(oi.line_total_cents)) x
        from public.order_items oi join public.orders o on o.id = oi.order_id join _rep_orders ro on ro.id = o.id
        join public.products p on p.id = oi.product_id
        where o.payment_status = 'confirmado' and (p_category_id is null or p.category_id = p_category_id)
        group by coalesce(nullif(oi.category_name, ''), 'Sem categoria')) t), '[]'::jsonb),
    'by_payment', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('method', p.method, 'count', count(*), 'amount_cents', sum(p.amount_cents)) x
        from public.payments p join _rep_orders ro on ro.id = p.order_id where p.kind = 'pagamento' group by p.method) t), '[]'::jsonb),
    'by_hour', coalesce((select jsonb_agg(jsonb_build_object('hour', h, 'orders', n, 'revenue_cents', rev) order by h) from (
        select to_char(date_trunc('hour', o.created_at at time zone v_tz), 'HH24":00"') h, count(*) n,
          coalesce(sum(o.total_cents) filter (where o.payment_status = 'confirmado'), 0) rev
        from public.orders o join _rep_orders ro on ro.id = o.id group by 1) x), '[]'::jsonb),
    'timeline', coalesce((select jsonb_agg(jsonb_build_object('t', t, 'orders', n, 'revenue_cents', rev) order by t) from (
        select to_char(date_trunc('hour', o.created_at at time zone v_tz) + floor(extract(minute from o.created_at at time zone v_tz) / 15) * interval '15 min', 'DD/MM HH24:MI') t,
          count(*) n, coalesce(sum(o.total_cents) filter (where o.payment_status = 'confirmado'), 0) rev
        from public.orders o join _rep_orders ro on ro.id = o.id group by 1) x), '[]'::jsonb)
  );
  return r;
end $$;

-- ---------------------------------------------------------------------
-- Linhas para exportação CSV / PDF (json, não jsonb, para manter a ordem das colunas)
-- ---------------------------------------------------------------------
create or replace function public.report_rows(p_event_id uuid, p_kind text, p_from timestamptz default null, p_to timestamptz default null)
returns json
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_tz text; v_from timestamptz := coalesce(p_from, '-infinity'); v_to timestamptz := coalesce(p_to, 'infinity');
begin
  if p_kind in ('estoque','movimentacoes') then
    perform public._require_role(array['admin']);
  else
    perform public._require_role(array['financeiro']);
  end if;
  select timezone into v_tz from public.settings where id = 1;

  if p_kind = 'vendas' then
    return coalesce((select json_agg(json_build_object(
      'Pedido', o.order_number, 'Data/hora', to_char(o.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'),
      'Canal', o.channel, 'Cliente', o.customer_name,
      'Itens', (select string_agg(oi.quantity || 'x ' || oi.product_name, '; ' order by oi.product_name) from public.order_items oi where oi.order_id = o.id),
      'Subtotal (R$)', o.subtotal_cents / 100.0, 'Desconto (R$)', o.discount_cents / 100.0, 'Total (R$)', o.total_cents / 100.0,
      'Custo (R$)', o.cost_total_cents / 100.0, 'Pagamento', o.payment_method, 'Situação do pagamento', o.payment_status,
      'Status', o.status, 'Motivo cancelamento', coalesce(o.cancel_reason, '')) order by o.order_number)
      from public.orders o where o.event_id = p_event_id and o.created_at >= v_from and o.created_at < v_to), '[]'::json);
  elsif p_kind = 'produtos' then
    return coalesce((select json_agg(x order by (x->>'Quantidade vendida')::int desc) from (
      select json_build_object('Produto', oi.product_name, 'Categoria', oi.category_name, 'Quantidade vendida', sum(oi.quantity),
        'Receita (R$)', sum(oi.line_total_cents) / 100.0, 'Custo (R$)', sum(oi.unit_cost_cents * oi.quantity) / 100.0,
        'Lucro bruto (R$)', (sum(oi.line_total_cents) - sum(oi.unit_cost_cents * oi.quantity)) / 100.0) x
      from public.order_items oi join public.orders o on o.id = oi.order_id
      where o.event_id = p_event_id and o.payment_status = 'confirmado' and o.created_at >= v_from and o.created_at < v_to
      group by oi.product_name, oi.category_name) t), '[]'::json);
  elsif p_kind = 'estoque' then
    return coalesce((select json_agg(json_build_object('Produto', p.name, 'Estoque inicial', ep.stock_initial,
        'Reposições', coalesce((select sum(m.quantity) from public.inventory_movements m where m.event_product_id = ep.id and m.kind = 'reposicao'), 0),
        'Ajustes', coalesce((select sum(m.quantity) from public.inventory_movements m where m.event_product_id = ep.id and m.kind = 'ajuste'), 0),
        'Vendidos (líquido)', -coalesce((select sum(m.quantity) from public.inventory_movements m where m.event_product_id = ep.id and m.kind in ('venda','devolucao')), 0),
        'Disponível', ep.stock_available, 'Mínimo', ep.stock_min,
        'Situação', case when ep.stock_available = 0 then 'Esgotado' when ep.stock_available <= ep.stock_min then 'Baixo' else 'OK' end) order by ep.sort_order)
      from public.event_products ep join public.products p on p.id = ep.product_id where ep.event_id = p_event_id), '[]'::json);
  elsif p_kind = 'movimentacoes' then
    return coalesce((select json_agg(json_build_object('Data/hora', to_char(m.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI:SS'),
        'Produto', p.name, 'Tipo', m.kind, 'Quantidade', m.quantity, 'Estoque após', m.stock_after, 'Pedido', o.order_number,
        'Motivo', m.reason, 'Responsável', coalesce(pr.full_name, '')) order by m.created_at)
      from public.inventory_movements m join public.event_products ep on ep.id = m.event_product_id join public.products p on p.id = ep.product_id
      left join public.orders o on o.id = m.order_id left join public.profiles pr on pr.id = m.created_by
      where m.event_id = p_event_id and m.created_at >= v_from and m.created_at < v_to), '[]'::json);
  elsif p_kind = 'pagamentos' then
    return coalesce((select json_agg(json_build_object('Data/hora', to_char(p.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'),
        'Pedido', o.order_number, 'Tipo', p.kind, 'Forma', p.method, 'Valor (R$)', p.amount_cents / 100.0,
        'Recebido (R$)', p.received_cents / 100.0, 'Troco (R$)', p.change_cents / 100.0, 'Observação', p.notes,
        'Responsável', coalesce(pr.full_name, '')) order by p.created_at)
      from public.payments p join public.orders o on o.id = p.order_id left join public.profiles pr on pr.id = p.created_by
      where p.event_id = p_event_id and p.created_at >= v_from and p.created_at < v_to), '[]'::json);
  elsif p_kind = 'despesas' then
    return coalesce((select json_agg(json_build_object('Data/hora', to_char(x.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'),
        'Descrição', x.description, 'Categoria', x.category, 'Valor (R$)', x.amount_cents / 100.0,
        'Investimento inicial', case when x.is_investment then 'sim' else 'não' end,
        'Pago com dinheiro do caixa', case when x.paid_with_cash then 'sim' else 'não' end,
        'Anulada', case when x.voided then 'sim (' || coalesce(x.void_reason, '') || ')' else 'não' end) order by x.created_at)
      from public.expenses x where x.event_id = p_event_id and x.created_at >= v_from and x.created_at < v_to), '[]'::json);
  elsif p_kind = 'avaliacoes' then
    return coalesce((select json_agg(json_build_object('Data/hora', to_char(r.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'),
        'Pedido', o.order_number, 'Produto', r.quality, 'Atendimento', r.service, 'Rapidez', r.speed,
        'Sistema digital', r.digital, 'Geral', r.overall, 'Comentário', r.comment) order by r.created_at)
      from public.customer_reviews r join public.orders o on o.id = r.order_id
      where r.event_id = p_event_id and r.created_at >= v_from and r.created_at < v_to), '[]'::json);
  elsif p_kind = 'atendimento' then
    return coalesce((select json_agg(json_build_object('Pedido', o.order_number, 'Canal', o.channel,
        'Criado', to_char(o.created_at at time zone v_tz, 'HH24:MI:SS'),
        'Pago', coalesce(to_char(o.paid_at at time zone v_tz, 'HH24:MI:SS'), ''),
        'Pronto', coalesce(to_char(o.ready_at at time zone v_tz, 'HH24:MI:SS'), ''),
        'Entregue', coalesce(to_char(o.delivered_at at time zone v_tz, 'HH24:MI:SS'), ''),
        'Preparo (min)', round(extract(epoch from (o.ready_at - coalesce(o.preparing_at, o.paid_at, o.created_at))) / 60.0, 1),
        'Espera total (min)', round(extract(epoch from (coalesce(o.delivered_at, o.ready_at) - o.created_at)) / 60.0, 1),
        'Status', o.status) order by o.order_number)
      from public.orders o where o.event_id = p_event_id and o.created_at >= v_from and o.created_at < v_to), '[]'::json);
  elsif p_kind = 'caixa' then
    return coalesce((select json_agg(json_build_object('Abertura', to_char(s.opened_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'),
        'Fechamento', coalesce(to_char(s.closed_at at time zone v_tz, 'DD/MM/YYYY HH24:MI'), 'aberto'),
        'Troco inicial (R$)', s.opening_cents / 100.0, 'Esperado (R$)', s.expected_cents / 100.0, 'Contado (R$)', s.counted_cents / 100.0,
        'Diferença (R$)', s.difference_cents / 100.0, 'Pix conferido (R$)', s.pix_counted_cents / 100.0, 'Observações', s.notes) order by s.opened_at)
      from public.cash_register_sessions s where s.event_id = p_event_id), '[]'::json);
  end if;
  perform public._fail('DADOS_INVALIDOS', 'Tipo de relatório desconhecido.');
  return null;
end $$;

-- Lista de avaliações para o painel (admin/financeiro)
create or replace function public.admin_list_reviews(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['financeiro']);
  return coalesce((select jsonb_agg(jsonb_build_object('order_number', o.order_number, 'quality', r.quality, 'service', r.service,
      'speed', r.speed, 'digital', r.digital, 'overall', r.overall, 'comment', r.comment, 'created_at', r.created_at) order by r.created_at desc)
    from public.customer_reviews r join public.orders o on o.id = r.order_id where r.event_id = p_event_id), '[]'::jsonb);
end $$;
