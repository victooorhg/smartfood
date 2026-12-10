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
