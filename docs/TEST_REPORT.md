# Relatório de testes

Data da última execução: **10/12/2026** (commit seguinte a `f5361b0`).

## Onde cada tipo de teste rodou

| Tipo | Ambiente | Situação |
|---|---|---|
| **Local** — unitários | Node 22, Vitest | ✅ executados |
| **Local** — banco de dados | PostgreSQL 16 com as **migrations reais** + camada que imita o Supabase (`dev/supabase-shim.sql`: papéis `anon`/`authenticated`, `auth.uid()`, JWT) | ✅ executados |
| **Local** — ponta a ponta (navegador) | Chromium (Playwright) + build de produção + `scripts/local-api.mjs` (imita PostgREST/GoTrue) usando o mesmo `@supabase/supabase-js` do site | ✅ executados |
| **Banco real (Supabase)** | — | ⏳ **pendente**: depende da criação do projeto Supabase pelo responsável |
| **Versão publicada (Cloudflare)** | — | ⏳ **pendente**: depende das contas GitHub/Cloudflare |
| **Pix em app de banco real** | — | ⏳ **pendente**: depende da chave Pix real da turma |

O ambiente de desenvolvimento não conseguiu baixar as imagens Docker do Supabase (bloqueio de rede), por
isso o banco foi testado com PostgreSQL puro + a camada de compatibilidade. As funções, permissões e RLS são
exatamente as mesmas que vão para o Supabase.

## Resultados

| Verificação | Comando | Resultado |
|---|---|---|
| TypeScript | `npm run typecheck` | ✅ sem erros |
| Lint | `npm run lint` | ✅ sem erros |
| Build de produção | `npm run build` | ✅ concluído |
| Auditoria de dependências | `npm audit` | ✅ 0 vulnerabilidades |
| Unitários | `npm run test:unit` | ✅ 8/8 |
| Banco de dados (integração) | `npm run test:db` | ✅ 27/27 |
| Ponta a ponta | `npm run test:e2e` | ✅ 8/8 cenários (cada um cobre vários dos 30 itens) |
| Erros no console do navegador | verificado em todos os cenários E2E | ✅ nenhum |
| Simulação da feira (seção 29) | `node scripts/simulate-fair.mjs` | ✅ 18/18 etapas — ver [SIMULACAO.md](SIMULACAO.md) |
| Script único de instalação | `supabase/setup_completo.sql` num banco vazio | ✅ aplicado sem erros (64 funções) |
| **Reprovados** | | **nenhum** na última execução |

## Os 30 testes obrigatórios

Legenda: **U** = unitário, **DB** = integração com banco, **E2E** = navegador, **SIM** = simulação.

| # | Teste | Onde | Situação |
|---|---|---|---|
| 1 | Acesso ao cardápio | DB, E2E | ✅ |
| 2 | Adição ao carrinho | U, E2E | ✅ |
| 3 | Alteração de quantidades | U, E2E | ✅ |
| 4 | Cálculo de valores | U, E2E | ✅ |
| 5 | Criação de pedido | DB, E2E, SIM | ✅ |
| 6 | Persistência dos dados (recarregar página, outro navegador) | DB, E2E | ✅ |
| 7 | Atualização do estoque | DB, SIM | ✅ |
| 8 | Sincronização entre dispositivos | E2E (dois navegadores independentes) | ✅ por consulta periódica · ⏳ Realtime instantâneo só no Supabase real |
| 9 | Confirmação de pagamento | DB, E2E, SIM | ✅ |
| 10 | Atualização do status | DB, E2E, SIM | ✅ |
| 11 | Painel público | DB, E2E, SIM | ✅ |
| 12 | Cancelamento | DB, E2E, SIM | ✅ |
| 13 | Devolução ao estoque (uma única vez) | DB, E2E, SIM | ✅ |
| 14 | Cadastro e edição de produtos | DB, E2E | ✅ (upload de foto para o Storage: ⏳ Supabase real) |
| 15 | Autenticação administrativa | E2E | ✅ local · ⏳ Supabase Auth real |
| 16 | Controle de permissões | DB, E2E | ✅ |
| 17 | Exportação de relatórios (CSV) | U, E2E | ✅ (PDF = impressão do navegador, verificado visualmente) |
| 18 | Avaliação do cliente | DB, E2E, SIM | ✅ |
| 19 | Criação e encerramento de eventos | DB, E2E, SIM | ✅ |
| 20 | Vendas presenciais | DB, E2E, SIM | ✅ |
| 21 | Responsividade em celulares | E2E (viewport de celular, sem rolagem horizontal) + revisão visual | ✅ |
| 22 | Geração de QR Codes (endereço público, não localhost) | E2E, SIM | ✅ |
| 23 | Manipulação de preços | DB | ✅ preço enviado pelo navegador é ignorado |
| 24 | Acesso a pedidos de terceiros | DB, E2E | ✅ número na URL não dá acesso; código secreto de 144 bits |
| 25 | Acesso administrativo sem autorização | DB, E2E | ✅ anon e conta sem perfil bloqueados no banco e na interface |
| 26 | Envio duplicado | DB, E2E | ✅ chave de idempotência |
| 27 | Última unidade disputada | DB, SIM | ✅ uma aceita, outra recusada, estoque 0 |
| 28 | Queda temporária de internet | E2E (rede derrubada no envio, reenvio) | ✅ sem duplicar |
| 29 | Cálculos financeiros | DB, SIM | ✅ conferidos à mão |
| 30 | Isolamento entre eventos | DB | ✅ |

### Testes extras de segurança (DB)

- Nenhuma tabela pública sem RLS; `anon` não lê nenhuma tabela diretamente.
- `anon` só executa as 5 funções públicas (cardápio, criar pedido, status, avaliação, painel).
- Todas as funções `SECURITY DEFINER` têm `search_path` fixo.
- Usuário não consegue se dar perfis; o administrador não remove o próprio perfil nem o último admin.
- Constraint impede estoque negativo mesmo por SQL direto.
- Limite de pedidos por cliente/minuto e por evento/minuto.
- Reservas não pagas expiram e liberam o estoque.
- Entrega exige pagamento confirmado, mesmo com preparo liberado sem pagamento.

## Revisão de exposição de dados

- O navegador recebe apenas a chave pública. `git grep` não encontra chaves secretas.
- Painel público: só números de senha e status (sem nome, valor, itens).
- Perfil preparação: lista de pedidos sem valores (o banco remove os campos, não só a tela).
- Relatório de movimentações de estoque e histórico de ações: só administrador.
- CSV protegido contra injeção de fórmulas do Excel.
- Cabeçalhos HTTP de segurança (CSP, X-Frame-Options, nosniff) em `public/_headers`.

## Correções feitas durante os testes

| Problema encontrado | Correção |
|---|---|
| Funções novas ficavam executáveis por `PUBLIC` por padrão | `alter default privileges ... revoke execute` + revogações explícitas |
| Agregações aninhadas no relatório | Reescritas com subconsultas |
| Colunas do CSV fora de ordem (`jsonb` reordena chaves) | Relatórios passam a retornar `json` |
| Carrinho reconciliava preços de forma assíncrona | Cálculo síncrono a partir dos itens atuais |
| Detalhe do pedido buscava dados durante a renderização | Movido para `useEffect` |
| Colunas do quadro de pedidos sobrepostas em telas de 1440px | Layout com rolagem horizontal até 2xl |
| Erros de tipos e lint (CSV, testes E2E) | Corrigidos |
| Busca do quadro não achava fichas de contingência | Busca passa a incluir a observação |
| Limite de 5 pedidos/min por IP poderia travar clientes no mesmo Wi-Fi | Elevado para 15/min por IP; teste cobre também o limite do evento |

## Publicação real (10/12/2026)

Ambiente: Supabase `smartfood` (ref `yizbvaumlghhmeajhdmd`, São Paulo, plano Free) + Cloudflare Worker
`smartfood` ligado ao GitHub (`https://smartfood.vhugo7930.workers.dev`).

| Verificação | Resultado |
|---|---|
| `setup_completo.sql` aplicado (arquivo conferido por SHA-256) | ✅ 15 tabelas, 64 funções, RLS em todas |
| Bucket `product-images` (público, 2 MB, só imagens) + 3 políticas de admin | ✅ |
| Publicação Realtime com `orders` e `event_products` | ✅ |
| Primeiro administrador (`bootstrap_first_admin`) | ✅ |
| Build e deploy no Cloudflare a partir da `main` | ✅ (1º deploy falhou pelo `_redirects`; corrigido com `wrangler.jsonc`) |
| Fluxo completo no banco real, como visitante e como admin (dentro de transação desfeita) | ✅ cardápio → pedido Pix (estoque 40→38) → acompanhamento → pagamento confirmado → preparo → pronto → entregue |
| Visitante lendo `orders` diretamente | ✅ negado |
| Avisos do Security Advisor | Esperados: funções `SECURITY DEFINER` expostas por desenho (acesso só por RPC) |

## Pendentes (precisam de um celular/navegador de verdade)

O ambiente de desenvolvimento não acessa `*.supabase.co` nem `*.workers.dev`, então estes itens ficam para a
[conferência pós-publicação](DEPLOY.md#4-conferência-após-publicar):

1. Site abre pelo endereço público e pelo QR Code; F5 em `/pedido/...` não dá 404.
2. **Realtime**: um pedido aparece no painel da equipe sem recarregar.
3. **Storage**: enviar uma foto de produto.
4. **Auth**: login real; cadastro público desligado (feito pelo responsável no painel do Supabase).
5. **Pix**: cadastrar a chave real e escanear o QR de teste com app de banco (recebedor e valor).
6. Teste de carga leve no ensaio: 5–10 celulares pedindo ao mesmo tempo pela rede da escola.

## Limitações conhecidas

- **Confirmação do Pix é manual** (por decisão: não há integração bancária gratuita confiável). O financeiro
  confere o extrato.
- **Sem modo offline completo**: sem internet, usa-se o procedimento de fichas do [CONTINGENCIA.md](CONTINGENCIA.md).
- Clientes acompanham o pedido por **consulta periódica** (a cada poucos segundos), não por Realtime, para não
  expor tabelas a visitantes anônimos. A equipe usa Realtime + consulta periódica de reserva.
- "Meus pedidos" fica salvo **no aparelho** do cliente; em outro aparelho é preciso o link.
- PDF é gerado pela função **Imprimir → Salvar como PDF** do navegador.
- Plano gratuito do Supabase pausa após 1 semana sem uso (ver DEPLOY.md).
- O limite anti-abuso usa o IP; no Wi-Fi da escola muitos clientes podem sair pelo mesmo IP. Por isso o limite
  por IP é folgado (15 pedidos/minuto), o limite do evento inteiro é ajustável em **Configurações** (padrão
  30/minuto) e a venda no balcão não tem limite. Se a fila online travar com a mensagem "Muitos pedidos",
  aumente o limite nas Configurações.
