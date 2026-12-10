# SmartFood — *Tecnologia que dá gosto!*

Lanchonete digital para a feira do **JEPP** da **Escola Henrique Gonçalves da Justa (HGJ) — 8º ano**.
O cliente lê um QR Code, escolhe os lanches no celular, paga com **Pix** ou **dinheiro** e acompanha o pedido
até a senha aparecer no **painel público**. A equipe trabalha num painel com perfis (administração, financeiro,
preparação e atendimento), controla estoque e caixa e, no fim, gera o **relatório final do JEPP**.

> Sem cadastro de clientes, sem serviços pagos, sem cartão de crédito. Tudo roda nos planos gratuitos do
> Supabase e do Cloudflare Pages.

## Funcionalidades

| Área | O que faz |
|---|---|
| Cardápio (cliente) | categorias, destaques, promoções, esgotados, busca, carrinho persistente, limites por item |
| Pedido | nome/apelido opcional, observação, Pix (QR + copia e cola com valor) ou dinheiro (com troco) |
| Acompanhamento | link privado com código secreto, linha do tempo, aviso sonoro, "Meus pedidos" no aparelho |
| Painel público | senhas "em preparo" e "prontas" em tela grande (TV/projetor), sem nomes nem valores |
| Equipe | quadro de pedidos (kanban), fila de preparo, venda no balcão, confirmação de pagamentos |
| Estoque | reserva atômica ao pedir, nunca fica negativo, devolução no cancelamento, histórico de movimentos |
| Financeiro | abertura/fechamento de caixa com conferência, despesas, estornos, CMV, lucro e margem |
| Relatórios | painel com gráficos, exportação CSV (Excel) e PDF (impressão), relatório final do JEPP |
| Eventos | vários eventos isolados (ensaio, feira, demonstração), duplicação de cardápio |
| Avaliações | nota de 1 a 5 por pedido entregue, via código de acompanhamento |
| QR Codes | QR do cardápio, do painel e cartaz pronto para imprimir |
| Segurança | RLS, acesso só por funções RPC, perfis, auditoria, limite de pedidos por minuto, idempotência |

## Tecnologias

React 19 + TypeScript + Vite + Tailwind CSS 4 + Lucide + React Router + Recharts + `qrcode`;
Supabase (PostgreSQL, Auth, Realtime, Storage, funções RPC); Cloudflare Pages; GitHub.

## Começando

| Quero… | Leia |
|---|---|
| Rodar no meu computador | [docs/SETUP.md](docs/SETUP.md) |
| Criar o banco no Supabase e o primeiro administrador | [docs/SETUP.md](docs/SETUP.md#2-supabase-banco-de-dados-real) |
| Publicar na internet | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Usar o painel como administrador | [docs/MANUAL_ADMINISTRADOR.md](docs/MANUAL_ADMINISTRADOR.md) |
| Trabalhar na feira (alunos) | [docs/MANUAL_ALUNOS.md](docs/MANUAL_ALUNOS.md) |
| Conferir tudo antes do dia | [docs/CHECKLIST_FEIRA.md](docs/CHECKLIST_FEIRA.md) |
| Saber o que fazer se algo falhar | [docs/CONTINGENCIA.md](docs/CONTINGENCIA.md) |
| Ver o que foi testado | [docs/TEST_REPORT.md](docs/TEST_REPORT.md) e [docs/SIMULACAO.md](docs/SIMULACAO.md) |
| Ver o andamento do projeto | [PROGRESS.md](PROGRESS.md) |
| Entender a arquitetura | [docs/PLANO_TECNICO.md](docs/PLANO_TECNICO.md) |

## Comandos

```bash
npm install          # dependências
npm run dev          # servidor de desenvolvimento (precisa de .env.local)
npm run build        # verificação de tipos + build de produção em dist/
npm run lint         # ESLint
npm run typecheck    # TypeScript
npm run test:unit    # testes unitários (Pix, carrinho, CSV, formatação)
npm run test:db      # testes do banco (precisa do PostgreSQL local, ver SETUP)
npm run test:e2e     # testes ponta a ponta no navegador (Playwright)
npm run build:sql    # gera supabase/setup_completo.sql a partir das migrations
```

## Estrutura

```
src/                 aplicação React (pages/public = clientes, pages/staff = equipe)
supabase/migrations  banco: tabelas, funções RPC, segurança (RLS), demonstração
supabase/setup_completo.sql  as migrations num arquivo só, para colar no SQL Editor
scripts/             ambiente local de testes e simulação da feira
tests/               unit, db (integração com PostgreSQL) e e2e (Playwright)
docs/                manuais, checklists e relatórios
```

## Segurança, em resumo

- O navegador usa **apenas a chave pública** do Supabase. A chave `service_role`/secreta nunca vai para o site.
- Visitantes não leem tabelas: tudo passa por funções no banco que validam preço, estoque e permissões.
- Não existe cadastro público. Contas da equipe são criadas no painel do Supabase e recebem perfis no SmartFood.
- Dados pessoais mínimos: só um nome/apelido opcional no pedido. Nada de CPF, telefone ou e-mail de clientes.
- O Pix é **estático com valor**. A confirmação do pagamento é **manual**, feita pelo financeiro conferindo o
  extrato do banco. Não há confirmação bancária automática.

## Créditos

Projeto da turma do 8º ano da Escola Henrique Gonçalves da Justa para o JEPP. As ilustrações dos produtos
de demonstração são originais e simples (SVG); troque pelas fotos reais dos seus produtos no painel.
