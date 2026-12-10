-- =====================================================================
-- SmartFood — 0002: funções auxiliares, funções públicas e de pedidos
-- Todas as funções privilegiadas: SECURITY DEFINER + search_path fixo +
-- checagem de perfil dentro da função.
-- Erros: message (texto para o usuário) + hint (código para a interface).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------
create or replace function public._fail(p_code text, p_msg text) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  raise exception using message = p_msg, hint = p_code, errcode = 'P0001';
end $$;

-- Remove caracteres de controle, espaços extras e limita o tamanho.
create or replace function public._clean(p_text text, p_max integer) returns text
language sql immutable set search_path = public, pg_temp as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', ' ', 'g'), '\s{2,}', ' ', 'g')), p_max)
$$;

create or replace function public.current_user_roles() returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(r.role order by r.role), '{}'::text[])
  from public.user_roles r
  join public.profiles p on p.id = r.user_id
  where r.user_id = auth.uid() and p.active
$$;

create or replace function public.has_any_role(p_roles text[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null
     and (('admin' = any(public.current_user_roles())) or (public.current_user_roles() && p_roles))
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and cardinality(public.current_user_roles()) > 0
$$;

-- Garante o perfil; devolve o id do usuário. 'admin' sempre passa.
create or replace function public._require_role(p_roles text[]) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    perform public._fail('NAO_AUTENTICADO', 'Faça login para continuar.');
  end if;
  if not public.has_any_role(p_roles) then
    perform public._fail('ACESSO_NEGADO', 'Você não tem permissão para esta ação.');
  end if;
  return auth.uid();
end $$;

create or replace function public._audit(p_action text, p_entity text, p_entity_id text, p_event uuid, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_logs(actor_id, action, entity, entity_id, event_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, p_event, coalesce(p_details, '{}'::jsonb));
$$;

create or replace function public._new_tracking_code() returns text
language sql volatile set search_path = public, pg_temp as $$
  -- 18 bytes aleatórios = 144 bits -> 24 caracteres base64url
  select translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_')
$$;

-- Identificador anônimo do cliente (hash do IP + evento) para limitar abusos.
create or replace function public._client_hash(p_event uuid) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare v_headers json; v_ip text;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then v_headers := null;
  end;
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1), v_headers ->> 'x-real-ip');
  v_ip := nullif(btrim(v_ip), '');
  if v_ip is null then return null; end if;
  return encode(extensions.digest(v_ip || ':' || p_event::text, 'sha256'), 'hex');
end $$;

-- ---------------------------------------------------------------------
-- Estoque: devolução (idempotente — no máximo uma vez por pedido)
-- ---------------------------------------------------------------------
create or replace function public._release_stock(p_order_id uuid, p_reason text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.orders; v_item record; v_after integer; v_count integer := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.stock_released then return 0; end if;

  for v_item in
    select oi.event_product_id, oi.quantity from public.order_items oi
    where oi.order_id = p_order_id order by oi.event_product_id
  loop
    update public.event_products set stock_available = stock_available + v_item.quantity
      where id = v_item.event_product_id returning stock_available into v_after;
    insert into public.inventory_movements(event_id, event_product_id, order_id, kind, quantity, stock_after, reason, created_by)
      values (v_order.event_id, v_item.event_product_id, p_order_id, 'devolucao', v_item.quantity, v_after, public._clean(p_reason, 300), auth.uid());
    v_count := v_count + 1;
  end loop;

  update public.orders set stock_released = true where id = p_order_id;
  return v_count;
end $$;

-- Cancela reservas não pagas vencidas (expiração configurável por evento).
create or replace function public._expire_stale_orders(p_event uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_n integer := 0;
begin
  for v_id in
    select id from public.orders
    where event_id = p_event and status = 'aguardando_pagamento' and payment_status = 'pendente'
      and expires_at is not null and expires_at < now() and unpaid_prep_authorized_by is null
    order by created_at
    for update skip locked
  loop
    perform public._release_stock(v_id, 'Reserva expirada sem pagamento');
    update public.orders set status = 'cancelado', cancelled_at = now(),
      cancel_reason = 'Reserva expirada: pagamento não confirmado a tempo' where id = v_id;
    insert into public.audit_logs(actor_id, action, entity, entity_id, event_id, details)
      values (null, 'pedido.expirado', 'orders', v_id::text, p_event, '{}'::jsonb);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- Resolução do evento público (slug, evento principal ou último aberto)
-- ---------------------------------------------------------------------
create or replace function public._public_event(p_slug text) returns public.events
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_event public.events;
begin
  if p_slug is not null and p_slug <> '' then
    select * into v_event from public.events where slug = lower(p_slug) and status <> 'rascunho';
  else
    select e.* into v_event from public.settings s join public.events e on e.id = s.active_event_id
      where s.id = 1 and e.status <> 'rascunho';
    if not found then
      select * into v_event from public.events where status in ('aberto','pausado')
        order by is_demo, opened_at desc nulls last limit 1;
    end if;
  end if;
  return v_event;
end $$;

create or replace function public._public_settings() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'business_name', s.business_name, 'slogan', s.slogan, 'school_name', s.school_name,
    'project_name', s.project_name, 'class_name', s.class_name, 'about_text', s.about_text,
    'logo_url', s.logo_url, 'public_base_url', s.public_base_url, 'timezone', s.timezone,
    'pix_enabled', s.pix_enabled and s.pix_key is not null or (s.pix_enabled and s.pix_static_qr_url is not null),
    'cash_enabled', s.cash_enabled, 'max_items_per_order', s.max_items_per_order)
  from public.settings s where s.id = 1
$$;

create or replace function public._event_public_json(e public.events) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when e.id is null then null else jsonb_build_object(
    'id', e.id, 'slug', e.slug, 'name', e.name, 'slogan', e.slogan, 'description', e.description,
    'location', e.location, 'event_date', e.event_date, 'opens_at', e.opens_at, 'closes_at', e.closes_at,
    'logo_url', e.logo_url, 'banner_url', e.banner_url, 'banner_text', e.banner_text,
    'pickup_info', e.pickup_info, 'status', e.status, 'is_demo', e.is_demo,
    'allow_cash', e.allow_cash, 'allow_pix', e.allow_pix,
    'colors', jsonb_build_object('primary', e.color_primary, 'dark', e.color_dark, 'accent', e.color_accent,
      'background', e.color_background, 'board_bg', e.board_bg, 'board_fg', e.board_fg)) end
$$;

-- ---------------------------------------------------------------------
-- PÚBLICO: cardápio
-- ---------------------------------------------------------------------
create or replace function public.get_public_menu(p_slug text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_event public.events;
begin
  v_event := public._public_event(p_slug);
  if v_event.id is null then
    return jsonb_build_object('settings', public._public_settings(), 'event', null, 'categories', '[]'::jsonb, 'products', '[]'::jsonb);
  end if;
  if v_event.status in ('aberto','pausado') then
    perform public._expire_stale_orders(v_event.id);
  end if;

  return jsonb_build_object(
    'settings', public._public_settings(),
    'event', public._event_public_json(v_event),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) order by c.sort_order, c.name)
      from public.categories c
      where c.active and exists (
        select 1 from public.event_products ep join public.products p on p.id = ep.product_id
        where ep.event_id = v_event.id and ep.is_visible and p.active and p.category_id = c.id)
    ), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ep.id, 'product_id', p.id, 'name', p.name, 'description', p.description,
        'category_id', p.category_id, 'image_url', p.image_url,
        'price_cents', ep.price_cents, 'promo_price_cents', ep.promo_price_cents,
        'ingredients', p.ingredients, 'allergens', p.allergens,
        'is_combo', p.is_combo, 'combo_description', p.combo_description,
        'is_featured', ep.is_featured, 'stock_available', ep.stock_available,
        'max_per_order', ep.max_per_order,
        'available', ep.is_available and ep.stock_available > 0,
        'low_stock', ep.stock_available > 0 and ep.stock_available <= ep.stock_min
      ) order by ep.sort_order, p.name)
      from public.event_products ep join public.products p on p.id = ep.product_id
      where ep.event_id = v_event.id and ep.is_visible and p.active
    ), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- Núcleo da criação de pedidos (uma única transação)
-- ---------------------------------------------------------------------
create or replace function public._create_order(
  p_event_id uuid, p_items jsonb, p_customer_name text, p_payment_method text,
  p_notes text, p_change_for_cents integer, p_idempotency_key uuid, p_channel text
) returns public.orders
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_event public.events;
  v_settings public.settings;
  v_existing public.orders;
  v_order public.orders;
  v_item record;
  v_ep record;
  v_total_qty integer;
  v_subtotal integer := 0;
  v_discount integer := 0;
  v_cost integer := 0;
  v_unit integer;
  v_hash text;
  v_recent integer;
  v_order_id uuid := gen_random_uuid();
  v_lines jsonb := '[]'::jsonb;
begin
  if p_idempotency_key is null then
    perform public._fail('DADOS_INVALIDOS', 'Pedido sem identificador de envio. Atualize a página e tente novamente.');
  end if;
  if p_payment_method not in ('pix','dinheiro') or p_payment_method is null then
    perform public._fail('PAGAMENTO_INVALIDO', 'Escolha Pix ou Dinheiro.');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform public._fail('CARRINHO_VAZIO', 'Seu carrinho está vazio.');
  end if;
  if jsonb_array_length(p_items) > 50 then
    perform public._fail('DADOS_INVALIDOS', 'Itens demais no pedido.');
  end if;

  -- Trava o evento: serializa numeração e checagens de estoque por evento.
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    perform public._fail('EVENTO_INEXISTENTE', 'Evento não encontrado.');
  end if;

  -- Reenvio do mesmo pedido (internet instável, clique duplo): devolve o já criado.
  select * into v_existing from public.orders where event_id = p_event_id and idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  if p_channel = 'online' and v_event.status <> 'aberto' then
    perform public._fail('EVENTO_FECHADO', case v_event.status when 'pausado' then 'Os pedidos estão pausados no momento. Tente novamente em instantes.' else 'Este evento não está recebendo pedidos.' end);
  end if;
  if p_channel = 'presencial' and v_event.status not in ('aberto','pausado') then
    perform public._fail('EVENTO_FECHADO', 'Abra o evento antes de registrar vendas.');
  end if;

  select * into v_settings from public.settings where id = 1;
  if p_payment_method = 'pix' and (not v_settings.pix_enabled or not v_event.allow_pix) then
    perform public._fail('PAGAMENTO_INVALIDO', 'Pix não está disponível neste evento.');
  end if;
  if p_payment_method = 'dinheiro' and (not v_settings.cash_enabled or not v_event.allow_cash) then
    perform public._fail('PAGAMENTO_INVALIDO', 'Pagamento em dinheiro não está disponível neste evento.');
  end if;

  perform public._expire_stale_orders(p_event_id);

  -- Limite de pedidos (anti-abuso) apenas para pedidos online.
  -- Por IP: 15/min (folgado porque o Wi-Fi da escola pode colocar muitos clientes no mesmo IP).
  -- Por evento: configurável em Configurações (max_orders_per_minute).
  if p_channel = 'online' then
    v_hash := public._client_hash(p_event_id);
    if v_hash is not null then
      select count(*) into v_recent from public.orders
        where client_hash = v_hash and created_at > now() - interval '1 minute';
      if v_recent >= 15 then
        perform public._fail('LIMITE_PEDIDOS', 'Muitos pedidos em sequência. Aguarde um minuto e tente de novo.');
      end if;
    end if;
    select count(*) into v_recent from public.orders
      where event_id = p_event_id and channel = 'online' and created_at > now() - interval '1 minute';
    if v_recent >= v_settings.max_orders_per_minute then
      perform public._fail('LIMITE_PEDIDOS', 'Muitos pedidos ao mesmo tempo. Aguarde alguns segundos e tente de novo.');
    end if;
  end if;

  -- Agrupa itens repetidos e valida quantidades
  begin
    select coalesce(sum(q), 0) into v_total_qty from (
      select (x->>'quantity')::integer as q from jsonb_array_elements(p_items) x) t;
  exception when others then
    perform public._fail('DADOS_INVALIDOS', 'Quantidade inválida no carrinho.');
  end;
  if v_total_qty > v_settings.max_items_per_order then
    perform public._fail('LIMITE_ITENS', format('Cada pedido pode ter no máximo %s itens.', v_settings.max_items_per_order));
  end if;

  insert into public.orders(id, event_id, order_number, tracking_code, idempotency_key, channel,
      customer_name, notes, payment_method, change_for_cents, subtotal_cents, discount_cents, total_cents,
      cost_total_cents, created_by, client_hash, expires_at)
    values (v_order_id, p_event_id, v_event.next_order_number, public._new_tracking_code(), p_idempotency_key, p_channel,
      public._clean(p_customer_name, 40), public._clean(p_notes, 200), p_payment_method,
      case when p_payment_method = 'dinheiro' and p_change_for_cents > 0 then least(p_change_for_cents, 100000) else null end,
      0, 0, 0, 0, auth.uid(), v_hash,
      case when p_channel = 'online' and v_event.reservation_expiry_minutes is not null
           then now() + make_interval(mins => v_event.reservation_expiry_minutes) end);

  for v_item in
    select (x->>'event_product_id')::uuid as ep_id, sum((x->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items) x
    group by 1 order by 1
  loop
    if v_item.ep_id is null or v_item.qty is null or v_item.qty < 1 then
      perform public._fail('DADOS_INVALIDOS', 'Quantidade inválida no carrinho.');
    end if;

    select ep.*, p.name as product_name, p.active as product_active, coalesce(c.name, '') as category_name
      into v_ep
      from public.event_products ep
      join public.products p on p.id = ep.product_id
      left join public.categories c on c.id = p.category_id
      where ep.id = v_item.ep_id and ep.event_id = p_event_id;
    if not found or not v_ep.product_active or not v_ep.is_visible then
      perform public._fail('PRODUTO_INDISPONIVEL', 'Um produto do carrinho não está mais no cardápio. Revise o carrinho.');
    end if;
    if not v_ep.is_available then
      perform public._fail('PRODUTO_INDISPONIVEL', format('%s está indisponível no momento.', v_ep.product_name));
    end if;
    if v_item.qty > v_ep.max_per_order then
      perform public._fail('LIMITE_ITENS', format('Máximo de %s unidade(s) de %s por pedido.', v_ep.max_per_order, v_ep.product_name));
    end if;

    -- Baixa condicional: só acontece se houver estoque suficiente AGORA.
    update public.event_products
       set stock_available = stock_available - v_item.qty
     where id = v_item.ep_id and stock_available >= v_item.qty
     returning stock_available into v_ep.stock_available;
    if not found then
      perform public._fail('ESTOQUE_INSUFICIENTE',
        format('Estoque insuficiente de %s. Restam %s unidade(s).', v_ep.product_name,
          (select stock_available from public.event_products where id = v_item.ep_id)));
    end if;

    v_unit := coalesce(v_ep.promo_price_cents, v_ep.price_cents);
    v_subtotal := v_subtotal + v_ep.price_cents * v_item.qty;
    v_discount := v_discount + (v_ep.price_cents - v_unit) * v_item.qty;
    v_cost := v_cost + v_ep.cost_cents * v_item.qty;

    insert into public.order_items(order_id, event_product_id, product_id, product_name, category_name, quantity,
        original_unit_price_cents, unit_price_cents, unit_cost_cents, line_total_cents)
      values (v_order_id, v_item.ep_id, v_ep.product_id, v_ep.product_name, v_ep.category_name, v_item.qty,
        v_ep.price_cents, v_unit, v_ep.cost_cents, v_unit * v_item.qty);

    insert into public.inventory_movements(event_id, event_product_id, order_id, kind, quantity, stock_after, reason, created_by)
      values (p_event_id, v_item.ep_id, v_order_id, 'venda', -v_item.qty, v_ep.stock_available,
        format('Pedido nº %s', v_event.next_order_number), auth.uid());
  end loop;

  update public.orders set subtotal_cents = v_subtotal, discount_cents = v_discount,
      total_cents = v_subtotal - v_discount, cost_total_cents = v_cost
    where id = v_order_id returning * into v_order;

  update public.events set next_order_number = next_order_number + 1 where id = p_event_id;
  return v_order;
end $$;

create or replace function public._order_receipt(o public.orders, p_replay boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'tracking_code', o.tracking_code,
    'total_cents', o.total_cents, 'status', o.status, 'payment_status', o.payment_status,
    'payment_method', o.payment_method, 'created_at', o.created_at, 'replay', p_replay)
$$;

-- PÚBLICO: cliente cria pedido (preços e estoque sempre do banco)
create or replace function public.create_order(
  p_event_id uuid, p_items jsonb, p_customer_name text, p_payment_method text,
  p_notes text default '', p_change_for_cents integer default null, p_idempotency_key uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.orders; v_replay boolean;
begin
  v_replay := exists(select 1 from public.orders where event_id = p_event_id and idempotency_key = p_idempotency_key);
  v_order := public._create_order(p_event_id, p_items, p_customer_name, p_payment_method, p_notes,
    p_change_for_cents, p_idempotency_key, 'online');
  if v_order.channel <> 'online' then
    perform public._fail('DADOS_INVALIDOS', 'Identificador de envio já utilizado.');
  end if;
  return public._order_receipt(v_order, v_replay);
end $$;

-- ---------------------------------------------------------------------
-- Pagamento (interno) — registra uma única vez
-- ---------------------------------------------------------------------
create or replace function public._confirm_payment(p_order_id uuid, p_received_cents integer, p_notes text)
returns public.orders
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.orders; v_session uuid; v_change integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.'); end if;
  if v_order.status = 'cancelado' then perform public._fail('TRANSICAO_INVALIDA', 'Pedido cancelado não pode ser pago.'); end if;
  if v_order.payment_status <> 'pendente' then
    perform public._fail('JA_PAGO', format('O pagamento do pedido nº %s já foi registrado.', v_order.order_number));
  end if;
  if v_order.payment_method = 'dinheiro' and p_received_cents is not null then
    if p_received_cents < v_order.total_cents then
      perform public._fail('VALOR_INSUFICIENTE', 'Valor recebido menor que o total do pedido.');
    end if;
    v_change := p_received_cents - v_order.total_cents;
  end if;

  select id into v_session from public.cash_register_sessions where event_id = v_order.event_id and status = 'aberto';

  insert into public.payments(order_id, event_id, kind, method, amount_cents, received_cents, change_cents, cash_session_id, notes, created_by)
    values (v_order.id, v_order.event_id, 'pagamento', v_order.payment_method, greatest(v_order.total_cents, 1),
      case when v_order.payment_method = 'dinheiro' then p_received_cents end, v_change, v_session,
      public._clean(p_notes, 300), auth.uid());

  update public.orders set payment_status = 'confirmado', paid_at = now(), expires_at = null,
      status = case when status = 'aguardando_pagamento' then 'confirmado' else status end
    where id = p_order_id returning * into v_order;
  perform public._audit('pagamento.confirmado', 'orders', v_order.id::text, v_order.event_id,
    jsonb_build_object('numero', v_order.order_number, 'valor', v_order.total_cents, 'forma', v_order.payment_method));
  return v_order;
end $$;

-- EQUIPE: venda presencial (balcão)
create or replace function public.staff_create_counter_order(
  p_event_id uuid, p_items jsonb, p_customer_name text, p_payment_method text,
  p_notes text default '', p_mark_paid boolean default false, p_received_cents integer default null,
  p_idempotency_key uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.orders; v_replay boolean;
begin
  perform public._require_role(array['atendimento','financeiro']);
  v_replay := exists(select 1 from public.orders where event_id = p_event_id and idempotency_key = p_idempotency_key);
  v_order := public._create_order(p_event_id, p_items, p_customer_name, p_payment_method, p_notes,
    case when p_received_cents is not null then p_received_cents end, p_idempotency_key, 'presencial');
  if not v_replay then
    perform public._audit('pedido.presencial', 'orders', v_order.id::text, p_event_id,
      jsonb_build_object('numero', v_order.order_number, 'valor', v_order.total_cents));
    if p_mark_paid then
      v_order := public._confirm_payment(v_order.id, p_received_cents, 'Pago no balcão');
    end if;
  end if;
  return public._order_receipt(v_order, v_replay);
end $$;

-- ---------------------------------------------------------------------
-- PÚBLICO: acompanhamento pelo código secreto
-- ---------------------------------------------------------------------
create or replace function public.get_order_status(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_order public.orders; v_event public.events; v_s public.settings; v_ahead integer;
begin
  if p_code is null or char_length(p_code) < 20 or char_length(p_code) > 64 then
    return null;
  end if;
  select * into v_order from public.orders where tracking_code = p_code;
  if not found then return null; end if;
  select * into v_event from public.events where id = v_order.event_id;
  if v_order.status = 'aguardando_pagamento' and v_event.status in ('aberto','pausado') then
    perform public._expire_stale_orders(v_event.id);
    select * into v_order from public.orders where id = v_order.id;
  end if;
  select * into v_s from public.settings where id = 1;

  select count(*) into v_ahead from public.orders o
   where o.event_id = v_order.event_id and o.status in ('confirmado','em_preparacao')
     and o.created_at < v_order.created_at;

  return jsonb_build_object(
    'order_number', v_order.order_number, 'status', v_order.status, 'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method, 'channel', v_order.channel,
    'customer_name', v_order.customer_name, 'notes', v_order.notes,
    'change_for_cents', v_order.change_for_cents,
    'subtotal_cents', v_order.subtotal_cents, 'discount_cents', v_order.discount_cents, 'total_cents', v_order.total_cents,
    'created_at', v_order.created_at, 'paid_at', v_order.paid_at, 'preparing_at', v_order.preparing_at,
    'ready_at', v_order.ready_at, 'delivered_at', v_order.delivered_at, 'cancelled_at', v_order.cancelled_at,
    'cancel_reason', v_order.cancel_reason, 'expires_at', v_order.expires_at,
    'orders_ahead', case when v_order.status in ('confirmado','em_preparacao') then v_ahead else null end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity,
        'unit_price_cents', oi.unit_price_cents, 'line_total_cents', oi.line_total_cents) order by oi.product_name)
      from public.order_items oi where oi.order_id = v_order.id), '[]'::jsonb),
    'event', public._event_public_json(v_event),
    'business', jsonb_build_object('name', v_s.business_name, 'slogan', v_s.slogan, 'logo_url', v_s.logo_url),
    'pix', case when v_order.payment_method = 'pix' and v_order.payment_status = 'pendente' and v_order.status <> 'cancelado' then
      jsonb_build_object('key', v_s.pix_key, 'receiver_name', v_s.pix_receiver_name, 'city', v_s.pix_city,
        'show_qr', v_s.pix_show_qr, 'instructions', v_s.pix_instructions, 'static_qr_url', v_s.pix_static_qr_url,
        'txid', 'SF' || v_order.order_number::text) end,
    'reviewed', exists(select 1 from public.customer_reviews r where r.order_id = v_order.id)
  );
end $$;

-- PÚBLICO: avaliação (uma por pedido, só após a entrega)
create or replace function public.submit_review(
  p_code text, p_quality integer, p_service integer, p_speed integer, p_digital integer, p_overall integer,
  p_comment text default ''
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.orders;
begin
  if p_code is null or char_length(p_code) < 20 then
    perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.');
  end if;
  select * into v_order from public.orders where tracking_code = p_code for update;
  if not found then perform public._fail('PEDIDO_INEXISTENTE', 'Pedido não encontrado.'); end if;
  if v_order.status <> 'entregue' then
    perform public._fail('AVALIACAO_INDISPONIVEL', 'A avaliação fica disponível depois que o pedido for entregue.');
  end if;
  if exists(select 1 from public.customer_reviews where order_id = v_order.id) then
    perform public._fail('JA_AVALIADO', 'Este pedido já foi avaliado. Obrigado!');
  end if;
  if least(p_quality, p_service, p_speed, p_digital, p_overall) < 1 or greatest(p_quality, p_service, p_speed, p_digital, p_overall) > 5
     or p_quality is null or p_service is null or p_speed is null or p_digital is null or p_overall is null then
    perform public._fail('DADOS_INVALIDOS', 'Escolha de 1 a 5 estrelas em cada item.');
  end if;
  insert into public.customer_reviews(order_id, event_id, quality, service, speed, digital, overall, comment)
    values (v_order.id, v_order.event_id, p_quality, p_service, p_speed, p_digital, p_overall, public._clean(p_comment, 500));
  return jsonb_build_object('ok', true);
end $$;

-- PÚBLICO: painel de senhas (somente números)
create or replace function public.get_public_board(p_slug text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_event public.events; v_s public.settings;
begin
  v_event := public._public_event(p_slug);
  select * into v_s from public.settings where id = 1;
  if v_event.id is null then
    return jsonb_build_object('event', null, 'business', jsonb_build_object('name', v_s.business_name, 'slogan', v_s.slogan, 'logo_url', v_s.logo_url),
      'preparing', '[]'::jsonb, 'ready', '[]'::jsonb, 'server_time', now());
  end if;
  return jsonb_build_object(
    'event', jsonb_build_object('name', v_event.name, 'slug', v_event.slug, 'logo_url', v_event.logo_url, 'status', v_event.status,
      'colors', jsonb_build_object('primary', v_event.color_primary, 'accent', v_event.color_accent, 'board_bg', v_event.board_bg, 'board_fg', v_event.board_fg)),
    'business', jsonb_build_object('name', v_s.business_name, 'slogan', v_s.slogan, 'logo_url', v_s.logo_url),
    'preparing', coalesce((select jsonb_agg(o.order_number order by o.created_at)
       from (select order_number, created_at from public.orders where event_id = v_event.id and status in ('confirmado','em_preparacao')
             order by created_at limit 40) o), '[]'::jsonb),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('n', o.order_number, 'ready_at', o.ready_at) order by o.ready_at desc)
       from (select order_number, ready_at from public.orders where event_id = v_event.id and status = 'pronto'
             order by ready_at desc limit 30) o), '[]'::jsonb),
    'server_time', now());
end $$;
