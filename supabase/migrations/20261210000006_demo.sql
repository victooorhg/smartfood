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
