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
