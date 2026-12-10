# Plano técnico — SmartFood

## Objetivo
Lanchonete digital para a feira JEPP (EEF Henrique Gonçalves da Justa — 8º ano): cardápio por QR Code,
pedidos sem cadastro, painéis da equipe, estoque, financeiro e relatórios, reutilizável em outros eventos.

## Arquitetura (sem servidor próprio)

```
 Navegador (React SPA, Cloudflare Pages)
   │  supabase-js (chave pública "anon")
   ▼
 Supabase
   ├─ Auth (e-mail + senha, só equipe; cadastro público desativado)
   ├─ PostgREST → funções RPC SQL (SECURITY DEFINER, search_path fixo)
   ├─ Realtime (postgres_changes em orders / event_products, só equipe)
   ├─ Storage (bucket público "product-images" para fotos/logotipos; escrita só admin)
   └─ PostgreSQL (RLS em todas as tabelas; anon sem acesso direto a tabelas)
```

Decisões principais:

1. **Toda escrita passa por funções RPC transacionais.** O navegador nunca grava tabelas diretamente.
   Preço, custo, total e estoque são calculados no banco. O cliente envia apenas `event_product_id` + quantidade.
2. **Cliente anônimo não lê tabelas.** Só chama `get_public_menu`, `create_order`, `get_order_status`,
   `submit_review`, `get_public_board`. Cada uma devolve o mínimo necessário.
3. **Acompanhamento por código secreto** (`tracking_code`, 128 bits aleatórios em base64url). O número do pedido
   não dá acesso a nada.
4. **Numeração por evento sem colisão:** `create_order` trava a linha do evento (`FOR UPDATE`) e incrementa
   `events.next_order_number`; há `UNIQUE(event_id, order_number)`.
5. **Estoque sem condição de corrida:** baixa com `UPDATE … SET stock_available = stock_available - q
   WHERE stock_available >= q` na mesma transação do pedido + `CHECK (stock_available >= 0)`.
6. **Idempotência:** `UNIQUE(event_id, idempotency_key)` em pedidos; reenvio devolve o mesmo pedido.
   Reposições de estoque e despesas também usam chave de idempotência.
7. **Devolução de estoque uma única vez:** flag `stock_released` + `UNIQUE(order_id, event_product_id, kind)`
   em `inventory_movements`.
8. **Pagamento nunca é automático:** Pix copia-e-cola/QR (BR Code estático com valor) gerado no navegador
   a partir da chave configurada; confirmação manual pela equipe financeira. `UNIQUE` parcial impede
   confirmar duas vezes.
9. **Preço e custo congelados** em `order_items` no momento da venda.
10. **Reservas não pagas expiram** (opcional, minutos configuráveis por evento) de forma "preguiçosa":
    expiram quando qualquer pedido é criado ou quando a equipe abre os painéis — sem cron pago.
    Há também a fila visível "Aguardando pagamento" para cancelamento manual.
11. **Tempo real com plano B:** painéis da equipe usam Realtime; se a conexão cair, consultam a cada
    poucos segundos. Telas públicas (cardápio, acompanhamento, painel de senhas) usam consulta periódica,
    o que evita expor linhas de tabela pela Realtime.
12. **Eventos isolados:** estoque, preços, numeração, pedidos, caixa, despesas e relatórios por `event_id`.
    Eventos de demonstração têm `is_demo = true` e ficam fora dos relatórios reais por padrão.

## Perfis (tabela `user_roles`)
admin · financeiro · preparacao · atendimento (um usuário pode ter mais de um). Cliente = anônimo.
Permissão checada **dentro de cada função SQL** (`require_role`). A interface só esconde o que o banco já bloqueia.

## Stack
React 19 + TypeScript 5.9 + Vite + Tailwind CSS 4 + React Router 7 + Recharts + qrcode + lucide-react.
Testes: Vitest (unidade + banco real PostgreSQL) e Playwright (ponta a ponta).

## Ambiente de testes local
Sem acesso às imagens Docker do Supabase neste ambiente, os testes usam:
- PostgreSQL 16 local com um "shim" que recria o essencial do Supabase (papéis `anon`, `authenticated`,
  `service_role`, esquema `auth`, `auth.uid()`, `auth.jwt()`), em `dev/supabase-shim.sql`;
- um gateway Node (`scripts/local-api.mjs`) que imita o PostgREST (`/rest/v1/rpc/*`) e o GoTrue
  (`/auth/v1/token`) usando JWT reais. Realtime e Storage não são emulados (o app cai no plano B).
As migrations são as mesmas que vão para o Supabase real.
