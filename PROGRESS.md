# PROGRESS — SmartFood

Última atualização: 10/12/2026.

## Situação geral

O código, o banco, os testes locais e a documentação estão prontos. **Falta publicar e validar com contas
reais** (Supabase, GitHub, Cloudflare e Pix da turma). O sistema **não** deve ser considerado pronto para a
feira até a conferência pós-publicação do [DEPLOY.md](docs/DEPLOY.md#4-conferência-após-publicar) passar.

## Fases

| Fase | Situação |
|---|---|
| 1 Planejamento técnico | ✅ [docs/PLANO_TECNICO.md](docs/PLANO_TECNICO.md) |
| 2 Estrutura inicial | ✅ Vite + React + TS + Tailwind, ESLint, Vitest, Playwright |
| 3 Banco e migrations | ✅ `supabase/migrations/` (6 arquivos) + `supabase/setup_completo.sql` |
| 4 Autenticação, autorização, segurança | ✅ RLS, RPC, perfis, auditoria · ⏳ Supabase Auth real |
| 5 Cardápio e carrinho | ✅ |
| 6 Pedidos e acompanhamento | ✅ |
| 7 Produtos e estoque | ✅ · ⏳ upload de fotos no Storage real |
| 8 Painel administrativo | ✅ |
| 9 Preparação e painel de senhas | ✅ · ⏳ Realtime real |
| 10 Financeiro | ✅ |
| 11 Relatórios e avaliações | ✅ |
| 12 Eventos | ✅ |
| 13 Personalização e QR Codes | ✅ |
| 14 Testes automatizados | ✅ 35 Vitest + 8 Playwright + simulação 18/18 |
| 15 Correções e otimizações | ✅ ver [TEST_REPORT.md](docs/TEST_REPORT.md#correções-feitas-durante-os-testes) |
| 16 Documentação | ✅ |
| 17 Publicação | ✅ Supabase + Cloudflare Worker em `https://smartfood.vhugo7930.workers.dev` |
| 18 Validação final | 🟡 banco real validado; falta conferência no celular ([TEST_REPORT.md](docs/TEST_REPORT.md#publicação-real-10122026)) |

## Próximos passos (em ordem)

1. **Responsável:** criar repositório no GitHub e conectar ao projeto → enviar o código (`git push`).
2. **Responsável:** criar projeto Supabase, rodar `setup_completo.sql`, criar primeiro admin
   ([SETUP.md §2](docs/SETUP.md#2-supabase-banco-de-dados-real)).
3. **Responsável:** criar projeto no Cloudflare Pages com as variáveis ([DEPLOY.md §2](docs/DEPLOY.md#2-cloudflare-pages)).
4. Conferência pós-publicação (Realtime, Storage, Auth, Pix, F5 nas rotas).
5. Ensaio com a turma no evento de demonstração; teste com 5–10 celulares na rede da escola.
6. Atualizar `docs/TEST_REPORT.md` com os resultados reais.

## Decisões técnicas

- **Acesso só por funções RPC** (`SECURITY DEFINER`, `search_path` fixo, checagem de perfil). Visitantes não
  têm privilégio em nenhuma tabela; equipe só tem `SELECT` com RLS em `orders` e `event_products` (para
  Realtime).
- **Dinheiro em centavos inteiros**; preço e custo congelados em `order_items`.
- **Estoque**: `UPDATE ... WHERE stock_available >= q` + `CHECK (>= 0)`; numeração por evento com bloqueio da
  linha do evento; `idempotency_key` único por evento.
- **Reservas não pagas expiram** sem serviço agendado: a expiração é aplicada de forma preguiçosa sempre que
  alguém consulta o cardápio/pedidos.
- **Código de acompanhamento** de 24 caracteres (144 bits); número do pedido sozinho não dá acesso.
- **Pix estático** (BR Code EMV com valor + CRC16), confirmação manual. Alternativa: QR fixo enviado pelo admin.
- **Clientes**: consulta periódica; **equipe**: Realtime + consulta periódica de reserva.
- **Despesas de investimento** são informativas (o custo já entra no CMV) para não contar duas vezes.
- **Limites anti-abuso**: 15 pedidos/min por IP; teto do evento configurável (padrão 30/min).
- **Demonstração** isolada em evento próprio (`is_demo`), nunca misturada com relatórios de outro evento.

## Ambiente de testes local

- PostgreSQL 16 em `127.0.0.1:54322` + `dev/supabase-shim.sql` (papéis e `auth.*` do Supabase).
- `scripts/local-api.mjs` imita PostgREST (`/rest/v1/rpc`) e GoTrue (`/auth/v1`), JWT HS256 com segredo
  **só de desenvolvimento**.
- `scripts/local-db.mjs` recria bancos de teste com usuários locais (`*@smartfood.local`).
- Não foi possível usar `supabase start` (Docker) nem baixar o PostgREST no ambiente de desenvolvimento.

## Histórico

- `9bb1072` Banco: schema, funções, RLS, demonstração, testes de integração.
- `2124d5e` Front-end completo, gateway local, E2E.
- `f5361b0` Simulação da feira, SQL único, ajustes de layout.
- (seguinte) Documentação, limite por IP ajustado, busca por observação.
