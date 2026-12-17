-- =====================================================================
-- SmartFood — CONFIGURAÇÃO COMPLETA DO BANCO (gerado por scripts/build-setup-sql.mjs)
-- Cole TUDO no Supabase > SQL Editor > New query e clique em RUN, UMA única vez,
-- em um projeto NOVO. Depois siga SETUP.md (criar o primeiro administrador).
-- Arquivos incluídos: 20261210000001_schema.sql, 20261210000002_core_functions.sql, 20261210000003_staff_functions.sql, 20261210000004_finance_reports.sql, 20261210000005_security.sql, 20261210000006_demo.sql, 20261217000007_palette.sql
-- =====================================================================

-- >>>>>>>>>> 20261210000001_schema.sql
-- =====================================================================
-- SmartFood — 0001: estrutura de tabelas
-- Valores monetários em CENTAVOS (integer). Datas em timestamptz (UTC),
-- exibidas no fuso America/Fortaleza.
-- =====================================================================
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Usuários internos
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 80),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.user_roles (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null check (role in ('admin','financeiro','preparacao','atendimento')),
  granted_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------------------------------------------------------------------
-- Configurações gerais (linha única)
-- ---------------------------------------------------------------------
create table public.settings (
  id                    smallint primary key default 1 check (id = 1),
  business_name         text not null default 'SmartFood' check (char_length(business_name) between 1 and 60),
  slogan                text not null default 'Tecnologia que dá gosto!' check (char_length(slogan) <= 120),
  school_name           text not null default 'Escola Henrique Gonçalves da Justa — HGJ' check (char_length(school_name) <= 120),
  project_name          text not null default 'Jovens Empreendedores Primeiros Passos — JEPP' check (char_length(project_name) <= 120),
  class_name            text not null default '8º ano do Ensino Fundamental' check (char_length(class_name) <= 80),
  about_text            text not null default '' check (char_length(about_text) <= 2000),
  logo_url              text check (logo_url is null or char_length(logo_url) <= 1000),
  public_base_url       text check (public_base_url is null or public_base_url ~ '^https?://'),
  timezone              text not null default 'America/Fortaleza',
  active_event_id       uuid,
  pix_enabled           boolean not null default true,
  pix_key               text check (pix_key is null or char_length(pix_key) <= 77),
  pix_receiver_name     text check (pix_receiver_name is null or char_length(pix_receiver_name) <= 25),
  pix_city              text check (pix_city is null or char_length(pix_city) <= 15),
  pix_show_qr           boolean not null default true,
  pix_instructions      text not null default 'Após pagar, mostre o comprovante no caixa. A equipe confirma o pagamento manualmente.' check (char_length(pix_instructions) <= 500),
  pix_static_qr_url     text check (pix_static_qr_url is null or char_length(pix_static_qr_url) <= 1000),
  cash_enabled          boolean not null default true,
  max_items_per_order   integer not null default 20 check (max_items_per_order between 1 and 200),
  max_orders_per_minute integer not null default 30 check (max_orders_per_minute between 1 and 1000),
  updated_at            timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ---------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------
create table public.events (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null check (char_length(name) between 2 and 100),
  slug                        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  slogan                      text check (slogan is null or char_length(slogan) <= 120),
  description                 text not null default '' check (char_length(description) <= 1000),
  location                    text not null default '' check (char_length(location) <= 200),
  event_date                  date,
  opens_at                    time,
  closes_at                   time,
  logo_url                    text check (logo_url is null or char_length(logo_url) <= 1000),
  banner_url                  text check (banner_url is null or char_length(banner_url) <= 1000),
  banner_text                 text not null default '' check (char_length(banner_text) <= 200),
  pickup_info                 text not null default 'Retire seu pedido no balcão da SmartFood quando sua senha aparecer no painel.' check (char_length(pickup_info) <= 500),
  status                      text not null default 'rascunho' check (status in ('rascunho','aberto','pausado','encerrado')),
  is_demo                     boolean not null default false,
  color_primary               text not null default '#16A34A' check (color_primary ~ '^#[0-9A-Fa-f]{6}$'),
  color_dark                  text not null default '#163D32' check (color_dark ~ '^#[0-9A-Fa-f]{6}$'),
  color_accent                text not null default '#F59E0B' check (color_accent ~ '^#[0-9A-Fa-f]{6}$'),
  color_background            text not null default '#FFF8ED' check (color_background ~ '^#[0-9A-Fa-f]{6}$'),
  board_bg                    text not null default '#0B1F19' check (board_bg ~ '^#[0-9A-Fa-f]{6}$'),
  board_fg                    text not null default '#FFFFFF' check (board_fg ~ '^#[0-9A-Fa-f]{6}$'),
  next_order_number           integer not null default 1 check (next_order_number >= 1),
  reservation_expiry_minutes  integer check (reservation_expiry_minutes is null or reservation_expiry_minutes between 5 and 240),
  allow_cash                  boolean not null default true,
  allow_pix                   boolean not null default true,
  created_by                  uuid references public.profiles(id) on delete set null,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  opened_at                   timestamptz,
  closed_at                   timestamptz
);
alter table public.settings
  add constraint settings_active_event_fk foreign key (active_event_id) references public.events(id) on delete set null;

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 2 and 40),
  icon        text not null default 'utensils' check (char_length(icon) <= 40),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.products (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 2 and 80),
  description          text not null default '' check (char_length(description) <= 500),
  category_id          uuid references public.categories(id) on delete set null,
  image_url            text check (image_url is null or char_length(image_url) <= 1000),
  default_price_cents  integer not null check (default_price_cents between 0 and 100000),
  default_cost_cents   integer not null default 0 check (default_cost_cents between 0 and 100000),
  ingredients          text not null default '' check (char_length(ingredients) <= 500),
  allergens            text not null default '' check (char_length(allergens) <= 300),
  is_combo             boolean not null default false,
  combo_description    text not null default '' check (char_length(combo_description) <= 300),
  active               boolean not null default true,   -- false = arquivado (nunca excluído se tem vendas)
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index products_category_idx on public.products(category_id);

-- Produto dentro de um evento: preço, custo e estoque próprios do evento.
create table public.event_products (
  id                 uuid primary key default gen_random_uuid(),
  event_id           uuid not null references public.events(id) on delete restrict,
  product_id         uuid not null references public.products(id) on delete restrict,
  price_cents        integer not null check (price_cents between 0 and 100000),
  promo_price_cents  integer check (promo_price_cents is null or promo_price_cents >= 0),
  cost_cents         integer not null default 0 check (cost_cents between 0 and 100000),
  stock_initial      integer not null default 0 check (stock_initial >= 0),
  stock_available    integer not null default 0 check (stock_available >= 0),
  stock_min          integer not null default 0 check (stock_min >= 0),
  max_per_order      integer not null default 10 check (max_per_order between 1 and 100),
  is_featured        boolean not null default false,
  is_available       boolean not null default true,   -- false = aparece como indisponível
  is_visible         boolean not null default true,   -- false = retirado do cardápio deste evento
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (event_id, product_id),
  check (promo_price_cents is null or promo_price_cents < price_cents)
);
create index event_products_event_idx on public.event_products(event_id, sort_order);

-- ---------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------
create table public.orders (
  id                         uuid primary key default gen_random_uuid(),
  event_id                   uuid not null references public.events(id) on delete restrict,
  order_number               integer not null check (order_number >= 1),
  tracking_code              text not null unique check (char_length(tracking_code) >= 20),
  idempotency_key            uuid not null,
  channel                    text not null check (channel in ('online','presencial')),
  customer_name              text not null default '' check (char_length(customer_name) <= 40),
  notes                      text not null default '' check (char_length(notes) <= 200),
  payment_method             text not null check (payment_method in ('pix','dinheiro')),
  change_for_cents           integer check (change_for_cents is null or change_for_cents >= 0),
  payment_status             text not null default 'pendente' check (payment_status in ('pendente','confirmado','estornado')),
  status                     text not null default 'aguardando_pagamento'
                               check (status in ('aguardando_pagamento','confirmado','em_preparacao','pronto','entregue','cancelado')),
  subtotal_cents             integer not null check (subtotal_cents >= 0),
  discount_cents             integer not null default 0 check (discount_cents >= 0),
  total_cents                integer not null check (total_cents >= 0),
  cost_total_cents           integer not null default 0 check (cost_total_cents >= 0),
  unpaid_prep_authorized_by  uuid references public.profiles(id) on delete set null,
  unpaid_prep_reason         text,
  stock_released             boolean not null default false,
  created_by                 uuid references public.profiles(id) on delete set null,
  client_hash                text,
  expires_at                 timestamptz,
  created_at                 timestamptz not null default now(),
  paid_at                    timestamptz,
  preparing_at               timestamptz,
  ready_at                   timestamptz,
  delivered_at               timestamptz,
  cancelled_at               timestamptz,
  cancel_reason              text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  updated_at                 timestamptz not null default now(),
  unique (event_id, order_number),
  unique (event_id, idempotency_key),
  check (total_cents = subtotal_cents - discount_cents)
);
create index orders_event_status_idx on public.orders(event_id, status);
create index orders_event_created_idx on public.orders(event_id, created_at);
create index orders_client_hash_idx on public.orders(client_hash, created_at);

create table public.order_items (
  id                         uuid primary key default gen_random_uuid(),
  order_id                   uuid not null references public.orders(id) on delete restrict,
  event_product_id           uuid not null references public.event_products(id) on delete restrict,
  product_id                 uuid not null references public.products(id) on delete restrict,
  product_name               text not null,
  category_name              text not null default '',
  quantity                   integer not null check (quantity between 1 and 100),
  original_unit_price_cents  integer not null check (original_unit_price_cents >= 0),
  unit_price_cents           integer not null check (unit_price_cents >= 0),
  unit_cost_cents            integer not null check (unit_cost_cents >= 0),
  line_total_cents           integer not null check (line_total_cents >= 0),
  unique (order_id, event_product_id),
  check (line_total_cents = unit_price_cents * quantity)
);
create index order_items_order_idx on public.order_items(order_id);
create index order_items_ep_idx on public.order_items(event_product_id);

-- ---------------------------------------------------------------------
-- Caixa e pagamentos
-- ---------------------------------------------------------------------
create table public.cash_register_sessions (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.events(id) on delete restrict,
  opened_by         uuid references public.profiles(id) on delete set null,
  opened_at         timestamptz not null default now(),
  opening_cents     integer not null default 0 check (opening_cents >= 0),
  closed_by         uuid references public.profiles(id) on delete set null,
  closed_at         timestamptz,
  expected_cents    integer,
  counted_cents     integer check (counted_cents is null or counted_cents >= 0),
  pix_counted_cents integer check (pix_counted_cents is null or pix_counted_cents >= 0),
  difference_cents  integer,
  notes             text not null default '' check (char_length(notes) <= 500),
  status            text not null default 'aberto' check (status in ('aberto','fechado'))
);
create unique index cash_one_open_per_event on public.cash_register_sessions(event_id) where status = 'aberto';

create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders(id) on delete restrict,
  event_id         uuid not null references public.events(id) on delete restrict,
  kind             text not null check (kind in ('pagamento','estorno')),
  method           text not null check (method in ('pix','dinheiro')),
  amount_cents     integer not null check (amount_cents > 0),
  received_cents   integer check (received_cents is null or received_cents >= 0),
  change_cents     integer check (change_cents is null or change_cents >= 0),
  cash_session_id  uuid references public.cash_register_sessions(id) on delete set null,
  notes            text not null default '' check (char_length(notes) <= 300),
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);
-- No máximo UM pagamento e UM estorno por pedido: impede confirmação dupla.
create unique index payments_one_per_kind on public.payments(order_id, kind);
create index payments_event_idx on public.payments(event_id, created_at);

create table public.expenses (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events(id) on delete restrict,
  description      text not null check (char_length(description) between 2 and 200),
  category         text not null default 'outros' check (category in ('insumos','embalagens','decoracao','marketing','transporte','outros')),
  amount_cents     integer not null check (amount_cents > 0 and amount_cents <= 10000000),
  is_investment    boolean not null default false,  -- compra de mercadoria/insumo antes da feira
  paid_with_cash   boolean not null default false,  -- saiu do caixa durante o evento
  idempotency_key  uuid not null unique,
  voided           boolean not null default false,
  void_reason      text,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index expenses_event_idx on public.expenses(event_id);

-- ---------------------------------------------------------------------
-- Estoque (histórico de movimentações)
-- ---------------------------------------------------------------------
create table public.inventory_movements (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.events(id) on delete restrict,
  event_product_id  uuid not null references public.event_products(id) on delete restrict,
  order_id          uuid references public.orders(id) on delete restrict,
  kind              text not null check (kind in ('estoque_inicial','reposicao','ajuste','venda','devolucao')),
  quantity          integer not null check (quantity <> 0),
  stock_after       integer not null check (stock_after >= 0),
  reason            text not null default '' check (char_length(reason) <= 300),
  idempotency_key   uuid unique,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now()
);
-- Cada pedido baixa e devolve cada produto no máximo uma vez
create unique index inv_once_per_order on public.inventory_movements(order_id, event_product_id, kind) where order_id is not null;
create index inv_event_idx on public.inventory_movements(event_id, created_at);

-- ---------------------------------------------------------------------
-- Avaliações
-- ---------------------------------------------------------------------
create table public.customer_reviews (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null unique references public.orders(id) on delete restrict,
  event_id      uuid not null references public.events(id) on delete restrict,
  quality       smallint not null check (quality between 1 and 5),
  service       smallint not null check (service between 1 and 5),
  speed         smallint not null check (speed between 1 and 5),
  digital       smallint not null check (digital between 1 and 5),
  overall       smallint not null check (overall between 1 and 5),
  comment       text not null default '' check (char_length(comment) <= 500),
  created_at    timestamptz not null default now()
);
create index reviews_event_idx on public.customer_reviews(event_id);

-- ---------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   text,
  event_id    uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_created_idx on public.audit_logs(created_at desc);

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.tg_touch_updated_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end $$;

create trigger t_profiles_touch before update on public.profiles for each row execute function public.tg_touch_updated_at();
create trigger t_settings_touch before update on public.settings for each row execute function public.tg_touch_updated_at();
create trigger t_events_touch before update on public.events for each row execute function public.tg_touch_updated_at();
create trigger t_categories_touch before update on public.categories for each row execute function public.tg_touch_updated_at();
create trigger t_products_touch before update on public.products for each row execute function public.tg_touch_updated_at();
create trigger t_event_products_touch before update on public.event_products for each row execute function public.tg_touch_updated_at();
create trigger t_orders_touch before update on public.orders for each row execute function public.tg_touch_updated_at();

-- Bloqueia exclusão de produtos/itens com histórico (defesa extra além das FKs RESTRICT)
create or replace function public.tg_block_delete() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin raise exception 'Exclusão definitiva não permitida em %; use arquivamento.', tg_table_name using errcode = 'P0001'; end $$;
create trigger t_orders_nodelete before delete on public.orders for each row execute function public.tg_block_delete();
create trigger t_order_items_nodelete before delete on public.order_items for each row execute function public.tg_block_delete();
create trigger t_payments_nodelete before delete on public.payments for each row execute function public.tg_block_delete();
create trigger t_inventory_nodelete before delete on public.inventory_movements for each row execute function public.tg_block_delete();
create trigger t_audit_nodelete before delete on public.audit_logs for each row execute function public.tg_block_delete();


-- >>>>>>>>>> 20261210000002_core_functions.sql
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


-- >>>>>>>>>> 20261210000003_staff_functions.sql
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


-- >>>>>>>>>> 20261210000004_finance_reports.sql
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


-- >>>>>>>>>> 20261210000005_security.sql
-- =====================================================================
-- SmartFood — 0005: segurança (RLS, privilégios), Realtime e Storage
-- =====================================================================

-- 1) RLS em TODAS as tabelas
alter table public.profiles               enable row level security;
alter table public.user_roles             enable row level security;
alter table public.settings               enable row level security;
alter table public.events                 enable row level security;
alter table public.categories             enable row level security;
alter table public.products               enable row level security;
alter table public.event_products         enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_items            enable row level security;
alter table public.payments               enable row level security;
alter table public.inventory_movements    enable row level security;
alter table public.expenses               enable row level security;
alter table public.cash_register_sessions enable row level security;
alter table public.customer_reviews       enable row level security;
alter table public.audit_logs             enable row level security;

-- 2) Fecha o acesso direto às tabelas (o Supabase concede tudo por padrão)
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
-- O PostgreSQL concede EXECUTE a PUBLIC em toda função nova: remove esse padrão global.
alter default privileges revoke execute on functions from public;

-- 3) Leitura direta SOMENTE para a equipe e SOMENTE nas tabelas usadas pela
--    Realtime (aviso de "algo mudou"; os dados são buscados pelas funções RPC).
grant select on public.orders, public.event_products to authenticated;
create policy staff_read_orders on public.orders for select to authenticated using (public.is_staff());
create policy staff_read_event_products on public.event_products for select to authenticated using (public.is_staff());
-- Nenhuma política para anon => anon não lê nada diretamente. Nenhuma política de escrita => só funções.

-- 4) Funções: revoga tudo e libera apenas as necessárias
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.get_public_menu(text),
  public.create_order(uuid, jsonb, text, text, text, integer, uuid),
  public.get_order_status(text),
  public.submit_review(text, integer, integer, integer, integer, integer, text),
  public.get_public_board(text)
to anon, authenticated;

grant execute on function
  public.current_user_roles(), public.has_any_role(text[]), public.is_staff(),
  public.staff_context(), public.staff_list_orders(uuid, text[], integer), public.staff_get_order(uuid),
  public.staff_confirm_payment(uuid, integer, text), public.staff_authorize_unpaid_prep(uuid, text),
  public.staff_advance_order(uuid, text), public.staff_cancel_order(uuid, text, boolean),
  public.staff_create_counter_order(uuid, jsonb, text, text, text, boolean, integer, uuid),
  public.admin_list_catalog(), public.admin_save_category(uuid, text, text, integer, boolean), public.admin_reorder_categories(uuid[]),
  public.admin_save_product(jsonb), public.admin_get_event_products(uuid), public.admin_save_event_product(jsonb),
  public.admin_reorder_event_products(uuid, uuid[]), public.admin_adjust_stock(uuid, integer, text, text, uuid),
  public.admin_list_movements(uuid, integer), public.admin_get_event(uuid), public.admin_save_event(jsonb),
  public.admin_set_event_status(uuid, text), public.admin_set_active_event(uuid),
  public.admin_duplicate_event(uuid, text, text, boolean, boolean), public.admin_update_settings(jsonb),
  public.admin_list_users(), public.admin_set_user_access(uuid, text, text[], boolean), public.admin_list_audit(integer),
  public.fin_cash_status(uuid), public.fin_open_cash(uuid, integer, text), public.fin_close_cash(uuid, integer, integer, text),
  public.fin_add_expense(uuid, text, text, integer, boolean, boolean, uuid), public.fin_void_expense(uuid, text),
  public.fin_list(uuid), public.report_summary(uuid, timestamptz, timestamptz, uuid, text),
  public.report_rows(uuid, text, timestamptz, timestamptz), public.admin_list_reviews(uuid)
to authenticated;
-- As funções internas (prefixo "_") e bootstrap_first_admin ficam sem acesso pela API.

-- 5) Realtime: equipe recebe aviso de mudanças em pedidos e estoque
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.event_products; exception when duplicate_object then null; end;
  end if;
end $$;

-- 6) Storage: bucket público de imagens; somente admin envia/altera/remove
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('product-images', 'product-images', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml'])
      on conflict (id) do update set public = true, file_size_limit = 2097152,
        allowed_mime_types = array['image/png','image/jpeg','image/webp','image/svg+xml'];
    execute $p$ drop policy if exists "smartfood admin insert" on storage.objects $p$;
    execute $p$ drop policy if exists "smartfood admin update" on storage.objects $p$;
    execute $p$ drop policy if exists "smartfood admin delete" on storage.objects $p$;
    execute $p$ create policy "smartfood admin insert" on storage.objects for insert to authenticated
      with check (bucket_id = 'product-images' and public.has_any_role(array['admin'])) $p$;
    execute $p$ create policy "smartfood admin update" on storage.objects for update to authenticated
      using (bucket_id = 'product-images' and public.has_any_role(array['admin'])) $p$;
    execute $p$ create policy "smartfood admin delete" on storage.objects for delete to authenticated
      using (bucket_id = 'product-images' and public.has_any_role(array['admin'])) $p$;
  end if;
end $$;


-- >>>>>>>>>> 20261210000006_demo.sql
-- =====================================================================
-- SmartFood — 0006: dados de DEMONSTRAÇÃO (opcionais, sempre is_demo = true)
-- Não roda sozinho: o admin clica em "Criar demonstração" no painel ou
-- executa  select public._seed_demo();  no SQL Editor.
-- Os produtos do catálogo criados aqui podem ser reaproveitados no evento
-- real (com preços/estoques próprios do evento real).
-- =====================================================================
create or replace function public._seed_demo() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_event uuid; v_cat jsonb := '{}'::jsonb; v_c record; v_p record; v_pid uuid; v_ep uuid; v_i integer := 0;
begin
  select id into v_event from public.events where slug = 'demonstracao';
  if found then return v_event; end if;

  for v_c in select * from (values ('Lanches','sandwich',1), ('Salgados','croissant',2), ('Doces','cake-slice',3),
                                   ('Bebidas','cup-soda',4), ('Combos','package',5), ('Promoções','badge-percent',6)) as t(name, icon, ord) loop
    insert into public.categories(name, icon, sort_order) values (v_c.name, v_c.icon, v_c.ord)
      on conflict (name) do update set icon = excluded.icon;
    v_cat := v_cat || jsonb_build_object(v_c.name, (select id from public.categories where name = v_c.name));
  end loop;

  insert into public.events(name, slug, slogan, description, location, event_date, opens_at, closes_at, banner_text, is_demo, status, opened_at)
    values ('Demonstração SmartFood', 'demonstracao', 'Tecnologia que dá gosto!',
      'Evento de DEMONSTRAÇÃO para treinar a equipe. As vendas daqui não entram nos relatórios do evento real.',
      'Pátio da escola', current_date, '08:00', '12:00', 'Peça pelo celular e retire sem fila!', true, 'aberto', now())
    returning id into v_event;

  for v_p in select * from (values
      ('Mini-hambúrguer', 'Pão macio, hambúrguer bovino e queijo.', 'Lanches', 500, 220, 40, 8, 'Pão, carne bovina, queijo muçarela', 'Glúten, lactose', false, '/img/products/hamburguer.svg', true),
      ('Cachorro-quente', 'Pão, salsicha, molho de tomate e batata palha.', 'Lanches', 400, 160, 40, 8, 'Pão, salsicha, molho de tomate, batata palha', 'Glúten', false, '/img/products/cachorro-quente.svg', false),
      ('Coxinha', 'Coxinha de frango crocante.', 'Salgados', 300, 110, 60, 10, 'Massa de trigo, frango desfiado', 'Glúten, lactose', false, '/img/products/coxinha.svg', true),
      ('Brownie', 'Brownie de chocolate caseiro.', 'Doces', 350, 130, 30, 6, 'Chocolate, ovos, farinha de trigo, açúcar', 'Glúten, ovos, lactose', false, '/img/products/brownie.svg', false),
      ('Brigadeiro', 'Brigadeiro tradicional.', 'Doces', 200, 50, 80, 10, 'Leite condensado, chocolate, granulado', 'Lactose', false, '/img/products/brigadeiro.svg', false),
      ('Suco natural', 'Suco natural de fruta (300 ml).', 'Bebidas', 250, 80, 50, 10, 'Polpa de fruta, água, açúcar', '', false, '/img/products/suco.svg', false),
      ('Refrigerante', 'Lata 350 ml gelada.', 'Bebidas', 300, 150, 48, 10, '', '', false, '/img/products/refrigerante.svg', false),
      ('Combo hambúrguer e suco', 'Mini-hambúrguer + suco natural. Economize R$ 0,50!', 'Combos', 700, 300, 20, 4, 'Ver itens do combo', 'Glúten, lactose', true, '/img/products/combo.svg', true)
    ) as t(name, descr, cat, price, cost, stock, smin, ingr, allerg, combo, img, featured) loop
    select id into v_pid from public.products where name = v_p.name and active order by created_at limit 1;
    if v_pid is null then
      insert into public.products(name, description, category_id, image_url, default_price_cents, default_cost_cents, ingredients, allergens, is_combo, combo_description)
        values (v_p.name, v_p.descr, (v_cat->>v_p.cat)::uuid, v_p.img, v_p.price, v_p.cost, v_p.ingr, v_p.allerg, v_p.combo,
                case when v_p.combo then '1 Mini-hambúrguer + 1 Suco natural (montado previamente, estoque próprio)' else '' end)
        returning id into v_pid;
    end if;
    v_i := v_i + 1;
    insert into public.event_products(event_id, product_id, price_cents, cost_cents, stock_initial, stock_available, stock_min, max_per_order, is_featured, sort_order)
      values (v_event, v_pid, v_p.price, v_p.cost, v_p.stock, v_p.stock, v_p.smin, 10, v_p.featured, v_i) returning id into v_ep;
    insert into public.inventory_movements(event_id, event_product_id, kind, quantity, stock_after, reason)
      values (v_event, v_ep, 'estoque_inicial', v_p.stock, v_p.stock, 'Estoque inicial (demonstração)');
  end loop;

  update public.settings set active_event_id = v_event where id = 1 and active_event_id is null;
  insert into public.audit_logs(actor_id, action, entity, entity_id, event_id) values (auth.uid(), 'demo.criada', 'events', v_event::text, v_event);
  return v_event;
end $$;

create or replace function public.admin_create_demo() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_role(array['admin']);
  return public._seed_demo();
end $$;

-- Encerra todos os eventos de demonstração e tira-os do link principal.
create or replace function public.admin_archive_demo() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  perform public._require_role(array['admin']);
  update public.events set status = 'encerrado', closed_at = coalesce(closed_at, now()) where is_demo and status <> 'encerrado';
  get diagnostics v_n = row_count;
  update public.settings set active_event_id = null where id = 1 and active_event_id in (select id from public.events where is_demo);
  perform public._audit('demo.arquivada', 'events', null, null, jsonb_build_object('eventos', v_n));
  return v_n;
end $$;

revoke execute on function public._seed_demo(), public.admin_create_demo(), public.admin_archive_demo() from public, anon, authenticated;
grant execute on function public.admin_create_demo(), public.admin_archive_demo() to authenticated;


-- >>>>>>>>>> 20261217000007_palette.sql
-- SmartFood — 0007: nova paleta padrão (vermelho, vinho, dourado e creme)
alter table public.events
  alter column color_primary set default '#C62828',
  alter column color_dark set default '#4A0D0F',
  alter column color_accent set default '#F5B027',
  alter column color_background set default '#FFF4E2';
alter table public.events alter column board_bg set default '#2A0607';

