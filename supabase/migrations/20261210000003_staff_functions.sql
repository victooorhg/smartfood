-- =====================================================================
-- SmartFood — 0003: funções da equipe (pedidos, produtos, estoque,
-- eventos, usuários, configurações)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Contexto do usuário logado
-- ---------------------------------------------------------------------
create or replace function public.staff_context() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_roles text[];
begin
  if v_uid is null then perform public._fail('NAO_AUTENTICADO', 'Faça login para continuar.'); end if;
  v_roles := public.current_user_roles();
  if cardinality(v_roles) = 0 then
    return jsonb_build_object('user_id', v_uid, 'email', (select email from auth.users where id = v_uid), 'roles', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'user_id', v_uid,
    'email', (select email from auth.users where id = v_uid),
    'full_name', (select full_name from public.profiles where id = v_uid),
    'roles', to_jsonb(v_roles),
    'settings', (select to_jsonb(s) from public.settings s where s.id = 1),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'slug', e.slug, 'status', e.status,
        'is_demo', e.is_demo, 'event_date', e.event_date, 'allow_cash', e.allow_cash, 'allow_pix', e.allow_pix,
        'color_primary', e.color_primary, 'color_dark', e.color_dark, 'color_accent', e.color_accent, 'color_background', e.color_background)
        order by (e.status in ('aberto','pausado')) desc, e.created_at desc) from public.events e), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- Pedidos — listagem para Kanban / preparo / balcão
-- ---------------------------------------------------------------------
create or replace function public.staff_list_orders(p_event_id uuid, p_statuses text[] default null, p_limit integer default 400)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_money boolean;
begin
  perform public._require_role(array['financeiro','preparacao','atendimento']);
  v_money := public.has_any_role(array['financeiro','atendimento']);
  perform public._expire_stale_orders(p_event_id);
  return coalesce((
    select jsonb_agg(x order by (x->>'created_at')) from (
      select jsonb_build_object(
        'id', o.id, 'order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status,
        'payment_method', o.payment_method, 'channel', o.channel, 'customer_name', o.customer_name, 'notes', o.notes,
        'change_for_cents', case when v_money then o.change_for_cents end,
        'total_cents', case when v_money then o.total_cents end,
        'created_at', o.created_at, 'paid_at', o.paid_at, 'preparing_at', o.preparing_at, 'ready_at', o.ready_at,
        'delivered_at', o.delivered_at, 'cancelled_at', o.cancelled_at, 'cancel_reason', o.cancel_reason,
        'expires_at', o.expires_at, 'unpaid_prep_authorized', o.unpaid_prep_authorized_by is not null,
        'refunded', o.payment_status = 'estornado',
        'items', (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity) order by oi.product_name)
                  from public.order_items oi where oi.order_id = o.id)
      ) as x
      from public.orders o
      where o.event_id = p_event_id
        and (p_statuses is null or o.status = any(p_statuses))
        and (o.status not in ('entregue','cancelado') or o.updated_at > now() - interval '12 hours' or p_statuses is not null)
      order by o.created_at desc
      limit least(greatest(p_limit, 1), 1000)
    ) t), '[]'::jsonb);
end $$;

create or replace function public.staff_get_order(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_o public.orders; v_money boolean;
begin
  perform public._require_role(array['financeiro','preparacao','atendimento']);
  v_money := public.has_any_role(array['financeiro','atendimento']);
  select * into v_o from public.orders where id = p_order_id;
  if not found then perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.'); end if;
  return jsonb_build_object(
    'id', v_o.id, 'event_id', v_o.event_id, 'order_number', v_o.order_number, 'status', v_o.status,
    'payment_status', v_o.payment_status, 'payment_method', v_o.payment_method, 'channel', v_o.channel,
    'customer_name', v_o.customer_name, 'notes', v_o.notes,
    'tracking_code', case when v_money then v_o.tracking_code end,
    'change_for_cents', case when v_money then v_o.change_for_cents end,
    'subtotal_cents', case when v_money then v_o.subtotal_cents end,
    'discount_cents', case when v_money then v_o.discount_cents end,
    'total_cents', case when v_money then v_o.total_cents end,
    'created_at', v_o.created_at, 'paid_at', v_o.paid_at, 'preparing_at', v_o.preparing_at, 'ready_at', v_o.ready_at,
    'delivered_at', v_o.delivered_at, 'cancelled_at', v_o.cancelled_at, 'cancel_reason', v_o.cancel_reason,
    'unpaid_prep_reason', v_o.unpaid_prep_reason, 'expires_at', v_o.expires_at,
    'items', (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity,
        'unit_price_cents', case when v_money then oi.unit_price_cents end,
        'line_total_cents', case when v_money then oi.line_total_cents end) order by oi.product_name)
      from public.order_items oi where oi.order_id = v_o.id),
    'payments', case when v_money then (select jsonb_agg(jsonb_build_object('kind', p.kind, 'method', p.method,
        'amount_cents', p.amount_cents, 'received_cents', p.received_cents, 'change_cents', p.change_cents,
        'notes', p.notes, 'created_at', p.created_at, 'by', pr.full_name) order by p.created_at)
      from public.payments p left join public.profiles pr on pr.id = p.created_by where p.order_id = v_o.id) end
  );
end $$;

-- Confirmar pagamento (financeiro)
create or replace function public.staff_confirm_payment(p_order_id uuid, p_received_cents integer default null, p_notes text default '')
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_o public.orders;
begin
  perform public._require_role(array['financeiro']);
  v_o := public._confirm_payment(p_order_id, p_received_cents, p_notes);
  return jsonb_build_object('id', v_o.id, 'status', v_o.status, 'payment_status', v_o.payment_status);
end $$;

-- Autorizar preparo antes do pagamento (somente admin, com justificativa)
create or replace function public.staff_authorize_unpaid_prep(p_order_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid; v_o public.orders;
begin
  v_uid := public._require_role(array['admin']);
  if char_length(public._clean(p_reason, 200)) < 3 then
    perform public._fail('DADOS_INVALIDOS', 'Informe o motivo da autorização.');
  end if;
  select * into v_o from public.orders where id = p_order_id for update;
  if not found or v_o.status <> 'aguardando_pagamento' then
    perform public._fail('TRANSICAO_INVALIDA', 'Só pedidos aguardando pagamento podem ser liberados.');
  end if;
  update public.orders set unpaid_prep_authorized_by = v_uid, unpaid_prep_reason = public._clean(p_reason, 200), expires_at = null
    where id = p_order_id;
  perform public._audit('pedido.preparo_sem_pagamento', 'orders', p_order_id::text, v_o.event_id,
    jsonb_build_object('numero', v_o.order_number, 'motivo', public._clean(p_reason, 200)));
  return jsonb_build_object('ok', true);
end $$;

-- Avançar status do atendimento, com transições válidas por perfil
create or replace function public.staff_advance_order(p_order_id uuid, p_to text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_o public.orders; v_ok boolean := false;
begin
  perform public._require_role(array['preparacao','atendimento']);
  select * into v_o from public.orders where id = p_order_id for update;
  if not found then perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.'); end if;

  if p_to = 'em_preparacao' then
    perform public._require_role(array['preparacao']);
    v_ok := v_o.status = 'confirmado' or (v_o.status = 'aguardando_pagamento' and v_o.unpaid_prep_authorized_by is not null);
    if v_ok then update public.orders set status = 'em_preparacao', preparing_at = now() where id = p_order_id; end if;
  elsif p_to = 'pronto' then
    perform public._require_role(array['preparacao']);
    v_ok := v_o.status = 'em_preparacao' or v_o.status = 'confirmado';
    if v_ok then update public.orders set status = 'pronto', ready_at = now(), preparing_at = coalesce(preparing_at, now()) where id = p_order_id; end if;
  elsif p_to = 'entregue' then
    perform public._require_role(array['atendimento']);
    if v_o.status = 'pronto' and v_o.payment_status <> 'confirmado' then
      perform public._fail('PAGAMENTO_PENDENTE', 'Confirme o pagamento antes de entregar.');
    end if;
    v_ok := v_o.status = 'pronto';
    if v_ok then update public.orders set status = 'entregue', delivered_at = now() where id = p_order_id; end if;
  end if;

  if not v_ok then
    perform public._fail('TRANSICAO_INVALIDA', format('Não é possível mudar o pedido nº %s de "%s" para "%s". Atualize a tela.', v_o.order_number, v_o.status, coalesce(p_to, '?')));
  end if;
  perform public._audit('pedido.status', 'orders', p_order_id::text, v_o.event_id,
    jsonb_build_object('numero', v_o.order_number, 'de', v_o.status, 'para', p_to));
  return jsonb_build_object('id', p_order_id, 'status', p_to);
end $$;

-- Cancelar pedido. Pendente: devolve estoque. Pago: registra estorno (devolução manual do dinheiro).
create or replace function public.staff_cancel_order(p_order_id uuid, p_reason text, p_return_stock boolean default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_o public.orders; v_reason text := public._clean(p_reason, 200); v_return boolean; v_session uuid;
begin
  perform public._require_role(array['financeiro','atendimento']);
  select * into v_o from public.orders where id = p_order_id for update;
  if not found then perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.'); end if;
  if v_o.status in ('cancelado','entregue') then
    perform public._fail('TRANSICAO_INVALIDA', format('O pedido nº %s já está %s.', v_o.order_number, case v_o.status when 'cancelado' then 'cancelado' else 'entregue' end));
  end if;
  if char_length(v_reason) < 3 then
    perform public._fail('DADOS_INVALIDOS', 'Informe o motivo do cancelamento.');
  end if;

  if v_o.payment_status = 'confirmado' then
    perform public._require_role(array['financeiro']);
    select id into v_session from public.cash_register_sessions where event_id = v_o.event_id and status = 'aberto';
    insert into public.payments(order_id, event_id, kind, method, amount_cents, cash_session_id, notes, created_by)
      values (v_o.id, v_o.event_id, 'estorno', v_o.payment_method, greatest(v_o.total_cents, 1), v_session,
        'Estorno registrado: ' || v_reason || '. Devolva o valor ao cliente (não é automático).', auth.uid());
    v_return := coalesce(p_return_stock, v_o.status = 'confirmado');
  else
    v_return := coalesce(p_return_stock, true);
  end if;

  if v_return then perform public._release_stock(v_o.id, 'Cancelamento: ' || v_reason); end if;

  update public.orders set status = 'cancelado', cancelled_at = now(), cancel_reason = v_reason, expires_at = null,
      payment_status = case when payment_status = 'confirmado' then 'estornado' else payment_status end
    where id = p_order_id;
  perform public._audit('pedido.cancelado', 'orders', p_order_id::text, v_o.event_id,
    jsonb_build_object('numero', v_o.order_number, 'motivo', v_reason, 'estorno', v_o.payment_status = 'confirmado', 'devolveu_estoque', v_return));
  return jsonb_build_object('id', p_order_id, 'status', 'cancelado', 'refund', v_o.payment_status = 'confirmado', 'stock_returned', v_return);
end $$;

-- ---------------------------------------------------------------------
-- Catálogo (admin)
-- ---------------------------------------------------------------------
create or replace function public.admin_list_catalog() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order, c.name) from public.categories c), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('has_sales', exists(select 1 from public.order_items oi where oi.product_id = p.id))
       order by p.active desc, p.name) from public.products p), '[]'::jsonb));
end $$;

create or replace function public.admin_save_category(p_id uuid, p_name text, p_icon text default 'utensils', p_sort integer default 0, p_active boolean default true)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._require_role(array['admin']);
  if p_id is null then
    insert into public.categories(name, icon, sort_order, active)
      values (public._clean(p_name, 40), coalesce(nullif(public._clean(p_icon, 40), ''), 'utensils'), coalesce(p_sort, 0), coalesce(p_active, true))
      returning id into v_id;
  else
    update public.categories set name = public._clean(p_name, 40), icon = coalesce(nullif(public._clean(p_icon, 40), ''), 'utensils'),
      sort_order = coalesce(p_sort, sort_order), active = coalesce(p_active, active) where id = p_id returning id into v_id;
    if v_id is null then perform public._fail('NAO_ENCONTRADO', 'Categoria não encontrada.'); end if;
  end if;
  perform public._audit('categoria.salva', 'categories', v_id::text, null, jsonb_build_object('nome', p_name));
  return v_id;
exception when unique_violation then
  perform public._fail('DUPLICADO', 'Já existe uma categoria com esse nome.'); return null;
end $$;

create or replace function public.admin_reorder_categories(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  update public.categories c set sort_order = t.ord
    from unnest(p_ids) with ordinality as t(id, ord) where c.id = t.id;
end $$;

create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_price integer; v_cost integer;
begin
  perform public._require_role(array['admin']);
  v_price := (p->>'default_price_cents')::integer;
  v_cost := coalesce((p->>'default_cost_cents')::integer, 0);
  if v_price is null or v_price < 0 or v_cost < 0 then
    perform public._fail('DADOS_INVALIDOS', 'Preço e custo devem ser valores positivos.');
  end if;
  if v_id is null then
    insert into public.products(name, description, category_id, image_url, default_price_cents, default_cost_cents,
        ingredients, allergens, is_combo, combo_description, active)
      values (public._clean(p->>'name', 80), public._clean(p->>'description', 500), nullif(p->>'category_id', '')::uuid,
        nullif(public._clean(p->>'image_url', 1000), ''), v_price, v_cost,
        public._clean(p->>'ingredients', 500), public._clean(p->>'allergens', 300),
        coalesce((p->>'is_combo')::boolean, false), public._clean(p->>'combo_description', 300), coalesce((p->>'active')::boolean, true))
      returning id into v_id;
  else
    update public.products set name = public._clean(p->>'name', 80), description = public._clean(p->>'description', 500),
        category_id = nullif(p->>'category_id', '')::uuid, image_url = nullif(public._clean(p->>'image_url', 1000), ''),
        default_price_cents = v_price, default_cost_cents = v_cost,
        ingredients = public._clean(p->>'ingredients', 500), allergens = public._clean(p->>'allergens', 300),
        is_combo = coalesce((p->>'is_combo')::boolean, false), combo_description = public._clean(p->>'combo_description', 300),
        active = coalesce((p->>'active')::boolean, active)
      where id = v_id returning id into v_id;
    if v_id is null then perform public._fail('NAO_ENCONTRADO', 'Produto não encontrado.'); end if;
  end if;
  perform public._audit('produto.salvo', 'products', v_id::text, null, p - 'image_url');
  return v_id;
end $$;

-- Produto no evento: preço, custo, estoque mínimo, destaque, promoção, limites
create or replace function public.admin_get_event_products(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return coalesce((select jsonb_agg(to_jsonb(ep) || jsonb_build_object(
      'product_name', p.name, 'product_active', p.active, 'image_url', p.image_url, 'category_id', p.category_id,
      'category_name', c.name, 'is_combo', p.is_combo,
      'sold', coalesce((select sum(oi.quantity) from public.order_items oi join public.orders o on o.id = oi.order_id
                         where oi.event_product_id = ep.id and o.status <> 'cancelado'), 0),
      'restocked', coalesce((select sum(m.quantity) from public.inventory_movements m where m.event_product_id = ep.id and m.kind = 'reposicao'), 0),
      'adjusted', coalesce((select sum(m.quantity) from public.inventory_movements m where m.event_product_id = ep.id and m.kind = 'ajuste'), 0)
    ) order by ep.sort_order, p.name)
    from public.event_products ep join public.products p on p.id = ep.product_id left join public.categories c on c.id = p.category_id
    where ep.event_id = p_event_id), '[]'::jsonb);
end $$;

create or replace function public.admin_save_event_product(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_event uuid := (p->>'event_id')::uuid;
  v_product uuid := (p->>'product_id')::uuid;
  v_price integer := (p->>'price_cents')::integer;
  v_promo integer := nullif(p->>'promo_price_cents', '')::integer;
  v_initial integer := coalesce((p->>'stock_initial')::integer, 0);
  v_status text;
begin
  perform public._require_role(array['admin']);
  if v_promo is not null and v_promo >= v_price then
    perform public._fail('DADOS_INVALIDOS', 'O preço promocional precisa ser menor que o preço normal.');
  end if;
  if v_id is null then
    select status into v_status from public.events where id = v_event;
    if v_status is null then perform public._fail('EVENTO_INEXISTENTE', 'Evento não encontrado.'); end if;
    if v_status = 'encerrado' then perform public._fail('EVENTO_ENCERRADO', 'Evento encerrado não pode ser alterado.'); end if;
    if v_initial < 0 then perform public._fail('DADOS_INVALIDOS', 'Estoque inicial inválido.'); end if;
    insert into public.event_products(event_id, product_id, price_cents, promo_price_cents, cost_cents, stock_initial, stock_available,
        stock_min, max_per_order, is_featured, is_available, is_visible, sort_order)
      values (v_event, v_product, v_price, v_promo, coalesce((p->>'cost_cents')::integer, 0), v_initial, v_initial,
        coalesce((p->>'stock_min')::integer, 0), coalesce((p->>'max_per_order')::integer, 10),
        coalesce((p->>'is_featured')::boolean, false), coalesce((p->>'is_available')::boolean, true), true,
        coalesce((p->>'sort_order')::integer, (select coalesce(max(sort_order), 0) + 1 from public.event_products where event_id = v_event)))
      returning id into v_id;
    if v_initial > 0 then
      insert into public.inventory_movements(event_id, event_product_id, kind, quantity, stock_after, reason, created_by)
        values (v_event, v_id, 'estoque_inicial', v_initial, v_initial, 'Estoque inicial', auth.uid());
    end if;
  else
    update public.event_products set price_cents = v_price, promo_price_cents = v_promo,
        cost_cents = coalesce((p->>'cost_cents')::integer, cost_cents),
        stock_min = coalesce((p->>'stock_min')::integer, stock_min),
        max_per_order = coalesce((p->>'max_per_order')::integer, max_per_order),
        is_featured = coalesce((p->>'is_featured')::boolean, is_featured),
        is_available = coalesce((p->>'is_available')::boolean, is_available),
        is_visible = coalesce((p->>'is_visible')::boolean, is_visible),
        sort_order = coalesce((p->>'sort_order')::integer, sort_order)
      where id = v_id returning event_id into v_event;
    if v_event is null then perform public._fail('NAO_ENCONTRADO', 'Produto do evento não encontrado.'); end if;
  end if;
  perform public._audit('evento_produto.salvo', 'event_products', v_id::text, v_event, p);
  return v_id;
exception when unique_violation then
  perform public._fail('DUPLICADO', 'Este produto já está no evento.'); return null;
end $$;

create or replace function public.admin_reorder_event_products(p_event_id uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  update public.event_products ep set sort_order = t.ord
    from unnest(p_ids) with ordinality as t(id, ord) where ep.id = t.id and ep.event_id = p_event_id;
end $$;

-- Reposição / correção de estoque (idempotente pela chave)
create or replace function public.admin_adjust_stock(p_event_product_id uuid, p_delta integer, p_kind text, p_reason text, p_idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ep public.event_products; v_after integer; v_reason text := public._clean(p_reason, 300); v_existing public.inventory_movements;
begin
  perform public._require_role(array['admin']);
  if p_idempotency_key is null then perform public._fail('DADOS_INVALIDOS', 'Operação sem identificador.'); end if;
  select * into v_existing from public.inventory_movements where idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('stock_after', v_existing.stock_after, 'replay', true); end if;

  if p_kind not in ('reposicao','ajuste') or p_delta is null or p_delta = 0 then
    perform public._fail('DADOS_INVALIDOS', 'Movimentação inválida.');
  end if;
  if p_kind = 'reposicao' and p_delta < 0 then perform public._fail('DADOS_INVALIDOS', 'Reposição deve ser positiva.'); end if;
  if p_kind = 'ajuste' and char_length(v_reason) < 3 then
    perform public._fail('DADOS_INVALIDOS', 'Informe a justificativa da correção.');
  end if;
  select * into v_ep from public.event_products where id = p_event_product_id for update;
  if not found then perform public._fail('NAO_ENCONTRADO', 'Produto do evento não encontrado.'); end if;
  if exists(select 1 from public.events where id = v_ep.event_id and status = 'encerrado') then
    perform public._fail('EVENTO_ENCERRADO', 'Evento encerrado não pode ser alterado.');
  end if;
  if v_ep.stock_available + p_delta < 0 then
    perform public._fail('ESTOQUE_NEGATIVO', format('O estoque não pode ficar negativo (disponível: %s).', v_ep.stock_available));
  end if;
  update public.event_products set stock_available = stock_available + p_delta where id = v_ep.id returning stock_available into v_after;
  insert into public.inventory_movements(event_id, event_product_id, kind, quantity, stock_after, reason, idempotency_key, created_by)
    values (v_ep.event_id, v_ep.id, p_kind, p_delta, v_after, coalesce(nullif(v_reason, ''), 'Reposição'), p_idempotency_key, auth.uid());
  perform public._audit('estoque.' || p_kind, 'event_products', v_ep.id::text, v_ep.event_id,
    jsonb_build_object('quantidade', p_delta, 'motivo', v_reason, 'estoque_final', v_after));
  return jsonb_build_object('stock_after', v_after, 'replay', false);
end $$;

create or replace function public.admin_list_movements(p_event_id uuid, p_limit integer default 300) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('id', m.id, 'kind', m.kind, 'quantity', m.quantity, 'stock_after', m.stock_after,
      'reason', m.reason, 'created_at', m.created_at, 'product_name', p.name, 'by', pr.full_name,
      'order_number', o.order_number) x
    from public.inventory_movements m
    join public.event_products ep on ep.id = m.event_product_id
    join public.products p on p.id = ep.product_id
    left join public.orders o on o.id = m.order_id
    left join public.profiles pr on pr.id = m.created_by
    where m.event_id = p_event_id order by m.created_at desc limit least(p_limit, 2000)) t), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Eventos (admin)
-- ---------------------------------------------------------------------
create or replace function public.admin_get_event(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin','financeiro']);
  return (select to_jsonb(e) from public.events e where e.id = p_event_id);
end $$;

create or replace function public.admin_save_event(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_status text;
begin
  perform public._require_role(array['admin']);
  if v_id is not null then
    select status into v_status from public.events where id = v_id;
    if v_status is null then perform public._fail('NAO_ENCONTRADO', 'Evento não encontrado.'); end if;
  end if;
  if v_id is null then
    insert into public.events(name, slug, slogan, description, location, event_date, opens_at, closes_at, logo_url, banner_url,
        banner_text, pickup_info, is_demo, color_primary, color_dark, color_accent, color_background, board_bg, board_fg,
        reservation_expiry_minutes, allow_cash, allow_pix, created_by)
      values (public._clean(p->>'name', 100), lower(public._clean(p->>'slug', 60)), nullif(public._clean(p->>'slogan', 120), ''),
        public._clean(p->>'description', 1000), public._clean(p->>'location', 200), nullif(p->>'event_date', '')::date,
        nullif(p->>'opens_at', '')::time, nullif(p->>'closes_at', '')::time,
        nullif(public._clean(p->>'logo_url', 1000), ''), nullif(public._clean(p->>'banner_url', 1000), ''),
        public._clean(p->>'banner_text', 200),
        coalesce(nullif(public._clean(p->>'pickup_info', 500), ''), 'Retire seu pedido no balcão da SmartFood quando sua senha aparecer no painel.'),
        coalesce((p->>'is_demo')::boolean, false),
        coalesce(p->>'color_primary', '#16A34A'), coalesce(p->>'color_dark', '#163D32'), coalesce(p->>'color_accent', '#F59E0B'),
        coalesce(p->>'color_background', '#FFF8ED'), coalesce(p->>'board_bg', '#0B1F19'), coalesce(p->>'board_fg', '#FFFFFF'),
        nullif(p->>'reservation_expiry_minutes', '')::integer,
        coalesce((p->>'allow_cash')::boolean, true), coalesce((p->>'allow_pix')::boolean, true), auth.uid())
      returning id into v_id;
    perform public._audit('evento.criado', 'events', v_id::text, v_id, jsonb_build_object('nome', p->>'name'));
  else
    update public.events set name = public._clean(p->>'name', 100), slug = lower(public._clean(p->>'slug', 60)),
        slogan = nullif(public._clean(p->>'slogan', 120), ''), description = public._clean(p->>'description', 1000),
        location = public._clean(p->>'location', 200), event_date = nullif(p->>'event_date', '')::date,
        opens_at = nullif(p->>'opens_at', '')::time, closes_at = nullif(p->>'closes_at', '')::time,
        logo_url = nullif(public._clean(p->>'logo_url', 1000), ''), banner_url = nullif(public._clean(p->>'banner_url', 1000), ''),
        banner_text = public._clean(p->>'banner_text', 200),
        pickup_info = coalesce(nullif(public._clean(p->>'pickup_info', 500), ''), pickup_info),
        color_primary = coalesce(p->>'color_primary', color_primary), color_dark = coalesce(p->>'color_dark', color_dark),
        color_accent = coalesce(p->>'color_accent', color_accent), color_background = coalesce(p->>'color_background', color_background),
        board_bg = coalesce(p->>'board_bg', board_bg), board_fg = coalesce(p->>'board_fg', board_fg),
        reservation_expiry_minutes = nullif(p->>'reservation_expiry_minutes', '')::integer,
        allow_cash = coalesce((p->>'allow_cash')::boolean, allow_cash), allow_pix = coalesce((p->>'allow_pix')::boolean, allow_pix)
      where id = v_id;
    perform public._audit('evento.editado', 'events', v_id::text, v_id, jsonb_build_object('nome', p->>'name'));
  end if;
  return v_id;
exception
  when unique_violation then perform public._fail('DUPLICADO', 'Já existe um evento com esse endereço (slug).'); return null;
  when check_violation then perform public._fail('DADOS_INVALIDOS', 'Verifique os campos: nome (mín. 2 letras), endereço só com letras minúsculas, números e hífen, cores no formato #RRGGBB.'); return null;
end $$;

create or replace function public.admin_set_event_status(p_event_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_e public.events; v_ok boolean;
begin
  perform public._require_role(array['admin']);
  select * into v_e from public.events where id = p_event_id for update;
  if not found then perform public._fail('NAO_ENCONTRADO', 'Evento não encontrado.'); end if;
  v_ok := (v_e.status = 'rascunho' and p_status in ('aberto','encerrado'))
       or (v_e.status = 'aberto' and p_status in ('pausado','encerrado'))
       or (v_e.status = 'pausado' and p_status in ('aberto','encerrado'))
       or (v_e.status = 'encerrado' and p_status = 'pausado');  -- reabrir (pausado) se encerrou por engano
  if not v_ok then
    perform public._fail('TRANSICAO_INVALIDA', format('Não é possível mudar o evento de "%s" para "%s".', v_e.status, p_status));
  end if;
  update public.events set status = p_status,
      opened_at = case when p_status = 'aberto' then coalesce(opened_at, now()) else opened_at end,
      closed_at = case when p_status = 'encerrado' then now() when v_e.status = 'encerrado' then null else closed_at end
    where id = p_event_id;
  if p_status = 'aberto' then
    update public.settings s set active_event_id = p_event_id
      where s.id = 1 and (s.active_event_id is null or exists(select 1 from public.events e where e.id = s.active_event_id and (e.status in ('encerrado','rascunho') or (e.is_demo and not v_e.is_demo))));
  end if;
  perform public._audit('evento.status', 'events', p_event_id::text, p_event_id, jsonb_build_object('de', v_e.status, 'para', p_status));
  return jsonb_build_object('status', p_status,
    'pending_unpaid', (select count(*) from public.orders where event_id = p_event_id and status = 'aguardando_pagamento'),
    'in_progress', (select count(*) from public.orders where event_id = p_event_id and status in ('confirmado','em_preparacao','pronto')));
end $$;

create or replace function public.admin_set_active_event(p_event_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  update public.settings set active_event_id = p_event_id where id = 1;
  perform public._audit('evento.principal', 'settings', '1', p_event_id, '{}'::jsonb);
end $$;

create or replace function public.admin_duplicate_event(p_source uuid, p_name text, p_slug text, p_copy_stock boolean default true, p_is_demo boolean default false)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_src public.events; v_new uuid; v_ep record; v_new_ep uuid;
begin
  perform public._require_role(array['admin']);
  select * into v_src from public.events where id = p_source;
  if not found then perform public._fail('NAO_ENCONTRADO', 'Evento de origem não encontrado.'); end if;
  insert into public.events(name, slug, slogan, description, location, logo_url, banner_url, banner_text, pickup_info, is_demo,
      color_primary, color_dark, color_accent, color_background, board_bg, board_fg, reservation_expiry_minutes, allow_cash, allow_pix, created_by)
    values (public._clean(p_name, 100), lower(public._clean(p_slug, 60)), v_src.slogan, v_src.description, v_src.location, v_src.logo_url,
      v_src.banner_url, v_src.banner_text, v_src.pickup_info, coalesce(p_is_demo, false), v_src.color_primary, v_src.color_dark,
      v_src.color_accent, v_src.color_background, v_src.board_bg, v_src.board_fg, v_src.reservation_expiry_minutes,
      v_src.allow_cash, v_src.allow_pix, auth.uid())
    returning id into v_new;
  for v_ep in select * from public.event_products where event_id = p_source order by sort_order loop
    insert into public.event_products(event_id, product_id, price_cents, promo_price_cents, cost_cents, stock_initial, stock_available,
        stock_min, max_per_order, is_featured, is_available, is_visible, sort_order)
      values (v_new, v_ep.product_id, v_ep.price_cents, v_ep.promo_price_cents, v_ep.cost_cents,
        case when p_copy_stock then v_ep.stock_initial else 0 end, case when p_copy_stock then v_ep.stock_initial else 0 end,
        v_ep.stock_min, v_ep.max_per_order, v_ep.is_featured, v_ep.is_available, v_ep.is_visible, v_ep.sort_order)
      returning id into v_new_ep;
    if p_copy_stock and v_ep.stock_initial > 0 then
      insert into public.inventory_movements(event_id, event_product_id, kind, quantity, stock_after, reason, created_by)
        values (v_new, v_new_ep, 'estoque_inicial', v_ep.stock_initial, v_ep.stock_initial, 'Estoque inicial (copiado)', auth.uid());
    end if;
  end loop;
  perform public._audit('evento.duplicado', 'events', v_new::text, v_new, jsonb_build_object('origem', p_source));
  return v_new;
exception
  when unique_violation then perform public._fail('DUPLICADO', 'Já existe um evento com esse endereço (slug).'); return null;
  when check_violation then perform public._fail('DADOS_INVALIDOS', 'Nome ou endereço (slug) inválido.'); return null;
end $$;

-- ---------------------------------------------------------------------
-- Configurações gerais (admin)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_settings(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  update public.settings set
    business_name = coalesce(nullif(public._clean(p->>'business_name', 60), ''), business_name),
    slogan = coalesce(public._clean(p->>'slogan', 120), slogan),
    school_name = coalesce(public._clean(p->>'school_name', 120), school_name),
    project_name = coalesce(public._clean(p->>'project_name', 120), project_name),
    class_name = coalesce(public._clean(p->>'class_name', 80), class_name),
    about_text = coalesce(left(p->>'about_text', 2000), about_text),
    logo_url = case when p ? 'logo_url' then nullif(public._clean(p->>'logo_url', 1000), '') else logo_url end,
    public_base_url = case when p ? 'public_base_url' then nullif(rtrim(public._clean(p->>'public_base_url', 300), '/'), '') else public_base_url end,
    pix_enabled = coalesce((p->>'pix_enabled')::boolean, pix_enabled),
    pix_key = case when p ? 'pix_key' then nullif(public._clean(p->>'pix_key', 77), '') else pix_key end,
    pix_receiver_name = case when p ? 'pix_receiver_name' then nullif(public._clean(p->>'pix_receiver_name', 25), '') else pix_receiver_name end,
    pix_city = case when p ? 'pix_city' then nullif(public._clean(p->>'pix_city', 15), '') else pix_city end,
    pix_show_qr = coalesce((p->>'pix_show_qr')::boolean, pix_show_qr),
    pix_instructions = coalesce(public._clean(p->>'pix_instructions', 500), pix_instructions),
    pix_static_qr_url = case when p ? 'pix_static_qr_url' then nullif(public._clean(p->>'pix_static_qr_url', 1000), '') else pix_static_qr_url end,
    cash_enabled = coalesce((p->>'cash_enabled')::boolean, cash_enabled),
    max_items_per_order = coalesce((p->>'max_items_per_order')::integer, max_items_per_order),
    max_orders_per_minute = coalesce((p->>'max_orders_per_minute')::integer, max_orders_per_minute)
  where id = 1;
  perform public._audit('configuracoes.salvas', 'settings', '1', null, p - 'about_text');
exception when check_violation then
  perform public._fail('DADOS_INVALIDOS', 'Verifique os campos (endereço público deve começar com https://; nome do recebedor até 25 letras; cidade até 15).');
end $$;

-- ---------------------------------------------------------------------
-- Usuários e perfis (admin). Contas são criadas no painel do Supabase.
-- ---------------------------------------------------------------------
create or replace function public.admin_list_users() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'full_name', coalesce(p.full_name, ''),
      'active', coalesce(p.active, false), 'has_profile', p.id is not null,
      'roles', coalesce((select jsonb_agg(r.role order by r.role) from public.user_roles r where r.user_id = u.id), '[]'::jsonb),
      'created_at', u.created_at) order by u.created_at)
    from auth.users u left join public.profiles p on p.id = u.id), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_access(p_user_id uuid, p_full_name text, p_roles text[], p_active boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid; v_admins integer;
begin
  v_uid := public._require_role(array['admin']);
  if not exists(select 1 from auth.users where id = p_user_id) then
    perform public._fail('NAO_ENCONTRADO', 'Usuário não encontrado.');
  end if;
  if p_roles is null then p_roles := '{}'; end if;
  if exists(select 1 from unnest(p_roles) r where r not in ('admin','financeiro','preparacao','atendimento')) then
    perform public._fail('DADOS_INVALIDOS', 'Perfil inválido.');
  end if;
  if p_user_id = v_uid and (not ('admin' = any(p_roles)) or not coalesce(p_active, true)) then
    perform public._fail('ACESSO_NEGADO', 'Você não pode remover seu próprio acesso de administrador.');
  end if;

  insert into public.profiles(id, full_name, active) values (p_user_id, public._clean(p_full_name, 80), coalesce(p_active, true))
    on conflict (id) do update set full_name = excluded.full_name, active = excluded.active;
  delete from public.user_roles where user_id = p_user_id and role <> all(p_roles);
  insert into public.user_roles(user_id, role, granted_by) select p_user_id, r, v_uid from unnest(p_roles) r
    on conflict do nothing;

  select count(*) into v_admins from public.user_roles r join public.profiles p on p.id = r.user_id where r.role = 'admin' and p.active;
  if v_admins = 0 then perform public._fail('ACESSO_NEGADO', 'É preciso manter pelo menos um administrador ativo.'); end if;
  perform public._audit('usuario.permissoes', 'profiles', p_user_id::text, null,
    jsonb_build_object('perfis', p_roles, 'ativo', p_active));
end $$;

-- Executar SOMENTE pelo SQL Editor do Supabase (papel postgres). Sem acesso pela API.
create or replace function public.bootstrap_first_admin(p_email text, p_full_name text default 'Administrador') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then
    raise exception 'Usuário % não existe. Crie-o primeiro em Authentication > Users > Add user.', p_email;
  end if;
  insert into public.profiles(id, full_name, active) values (v_id, p_full_name, true)
    on conflict (id) do update set active = true;
  insert into public.user_roles(user_id, role) values (v_id, 'admin') on conflict do nothing;
  insert into public.audit_logs(actor_id, action, entity, entity_id, details)
    values (null, 'usuario.primeiro_admin', 'profiles', v_id::text, jsonb_build_object('email', p_email));
  return 'OK: ' || p_email || ' agora é administrador.';
end $$;

create or replace function public.admin_list_audit(p_limit integer default 200) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('id', a.id, 'action', a.action, 'entity', a.entity, 'entity_id', a.entity_id,
      'details', a.details, 'created_at', a.created_at, 'by', coalesce(p.full_name, case when a.actor_id is null then 'sistema' else '?' end),
      'event_name', e.name) x
    from public.audit_logs a left join public.profiles p on p.id = a.actor_id left join public.events e on e.id = a.event_id
    order by a.id desc limit least(p_limit, 1000)) t), '[]'::jsonb);
end $$;
