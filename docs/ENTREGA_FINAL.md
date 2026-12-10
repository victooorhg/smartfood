# SmartFood — Entrega final

10/12/2026 · Escola Henrique Gonçalves da Justa (HGJ) · JEPP · 8º ano

> **Situação honesta:** o sistema está completo e testado **localmente** (banco PostgreSQL com as mesmas
> regras do Supabase, navegador real e simulação da feira). Ele **ainda não foi publicado** nem validado com o
> Supabase real, porque isso depende de contas que só você pode criar. Portanto **não está "100% pronto para a
> feira"** até a conferência pós-publicação (item 9) passar.

## 1. Resumo do sistema

Lanchonete digital: o visitante lê o QR Code, monta o pedido no celular, paga com Pix (QR com valor ou
copia e cola) ou dinheiro, e acompanha até a senha aparecer na TV. A equipe trabalha com perfis
(administrador, financeiro, preparação, atendimento), controla estoque e caixa, registra vendas no balcão e,
no fim, emite relatórios e o relatório final do JEPP. Funciona para outros eventos sem mexer no código.

## 2. Arquitetura

```
Celular/PC (React SPA no Cloudflare Pages)
   │  chave PÚBLICA do Supabase
   ▼
Supabase
 ├─ Auth (só equipe; sem cadastro público)
 ├─ PostgreSQL: tabelas com RLS, ZERO acesso direto de visitantes
 │    └─ 64 funções RPC: validam preço, estoque, perfil, idempotência, limites
 ├─ Realtime (painéis da equipe) + consulta periódica de reserva
 └─ Storage (fotos de produtos, só admin envia)
```

Detalhes: [PLANO_TECNICO.md](PLANO_TECNICO.md) e [PROGRESS.md](../PROGRESS.md#decisões-técnicas).

## 3. Estrutura dos arquivos

```
README.md  PROGRESS.md  package.json  vite.config.ts  playwright.config.ts  .env.example  .gitignore
public/          _redirects (rotas), _headers (segurança), logo.svg, img/products/*.svg
src/
  App.tsx, main.tsx, index.css
  lib/           supabase, api (RPC + novas tentativas), pix (BR Code), cart, csv, report, auth, hooks…
  components/    ui, common, PixPayment, ImageInput, charts, ReportFilters
  pages/public/  MenuPage, CheckoutPage, OrderPage, BoardPage, AboutPage, SimplePages
  pages/staff/   Login, StaffRoutes, Dashboard, Orders (kanban), Prep, Counter, Finance, Products,
                 Stock, Events, Reports, JeppReport, Reviews, Qr, Users, Settings, Audit
supabase/
  migrations/    0001 schema · 0002 funções principais · 0003 equipe/admin · 0004 financeiro/relatórios
                 0005 segurança (RLS, permissões, Realtime, Storage) · 0006 demonstração
  setup_completo.sql (tudo num arquivo, para o SQL Editor) · seed_demo.sql · config.toml
scripts/         local-db, local-api (imita Supabase), simulate-fair, build-setup-sql
tests/           unit/ · db/ (27 testes de banco) · e2e/ (8 cenários Playwright)
dev/             supabase-shim.sql (só para testes locais)
docs/            SETUP, DEPLOY, MANUAL_ADMINISTRADOR, MANUAL_ALUNOS, CHECKLIST_FEIRA,
                 CONTINGENCIA, TEST_REPORT, SIMULACAO, PLANO_TECNICO, ENTREGA_FINAL
```

## 4 e 5. Funcionalidades e classificação

Legenda: ✅ **Implementada e testada** · 🟡 **Implementada, dependente de validação externa** ·
⏳ **Pendente** · ➖ **Não aplicável**

| Módulo / funcionalidade | Classificação |
|---|---|
| Cardápio digital (categorias, destaques, busca, esgotado, alergênicos, banner, promoções, combos) | ✅ |
| Carrinho persistente, limites, revalidação de preço/estoque no banco | ✅ |
| Finalização (apelido opcional, observação, Pix/dinheiro com troco) | ✅ |
| Pix: BR Code estático com valor + copia e cola (CRC conferido com exemplo do Banco Central) | ✅ código · 🟡 leitura por app de banco real |
| Pix: QR fixo enviado pelo administrador (alternativa) | ✅ cadastro · 🟡 upload no Storage real |
| Confirmação manual de pagamento pelo financeiro | ✅ |
| Acompanhamento com código seguro, linha do tempo, "Meus pedidos", aviso sonoro | ✅ |
| Atualização automática do pedido do cliente (consulta periódica) | ✅ |
| Quadro de pedidos (kanban) com ações por perfil e transições validadas | ✅ |
| Novos pedidos instantâneos na equipe (Realtime) | 🟡 (consulta periódica de reserva ✅) |
| Painel de preparação (sem valores; não pagos só com liberação registrada) | ✅ |
| Painel público de senhas (tela cheia, sem nomes/valores, som opcional, cores) | ✅ |
| Venda no balcão | ✅ |
| Estoque: reserva atômica, sem negativo, última unidade, devolução única, expiração de reservas, reposição/correção idempotentes, histórico | ✅ |
| Financeiro: caixa (abertura/fechamento/diferença), despesas, estornos, indicadores | ✅ |
| Dashboard com indicadores e gráficos reais, filtros | ✅ |
| Relatórios CSV (9 tipos) com cabeçalho da escola/evento/período | ✅ |
| Relatório em PDF (impressão do navegador) e relatório final JEPP | ✅ (verificado visualmente) |
| Avaliações 1–5 (5 critérios + comentário), uma por pedido | ✅ |
| Eventos: criar, editar, abrir, pausar, encerrar, duplicar, isolamento | ✅ |
| Produtos e categorias: CRUD, inativar, reordenar, destaque, promoção, limites | ✅ |
| Fotos de produtos (compressão no navegador + Storage) | 🟡 |
| Configurações gerais e cores personalizáveis | ✅ |
| QR Codes (cardápio, avaliação, painel, página Sobre) PNG/SVG/copiar/imprimir + cartaz A4 | ✅ |
| Usuários e perfis (sem cadastro público; perfis no banco) | ✅ local · 🟡 Supabase Auth real |
| Auditoria de ações críticas | ✅ |
| Segurança (RLS, RPC, search_path, anti-preço, anti-duplicação, limites, privilégios) | ✅ |
| Dados de demonstração separados e removíveis | ✅ |
| Publicação no GitHub | ⏳ aguardando repositório |
| Banco no Supabase real | ⏳ aguardando projeto |
| Site no Cloudflare Pages | ⏳ aguardando conta |
| Modo offline completo | ➖ (substituído pelo procedimento de fichas — CONTINGENCIA.md) |
| Confirmação bancária automática do Pix | ➖ (proibido pelo escopo; confirmação é manual) |

## 6. Resultado dos testes

TypeScript ✅ · Lint ✅ · Build ✅ · `npm audit` 0 vulnerabilidades ✅ · Unitários 8/8 ✅ · Banco 27/27 ✅ ·
Navegador 8/8 cenários ✅ (sem erros no console) · Simulação da feira 18/18 ✅ · 30 testes obrigatórios
cobertos localmente. Detalhes e pendentes: [TEST_REPORT.md](TEST_REPORT.md), [SIMULACAO.md](SIMULACAO.md).

## 7. Executar localmente

[SETUP.md §1](SETUP.md#1-rodar-no-computador-desenvolvimento): `npm install`, `.env.local` com URL e chave
pública, `npm run dev`.

## 8. Publicação

[DEPLOY.md](DEPLOY.md): GitHub → Cloudflare Pages (`npm run build`, saída `dist`, variáveis `VITE_*`).

## 9. Etapas que dependem de você

1. **GitHub:** criar o repositório `smartfood` (privado) e conectá-lo ao projeto, ou enviar o código você
   mesmo (DEPLOY.md §1).
2. **Supabase:** criar o projeto (plano Free, região São Paulo), rodar `setup_completo.sql`, desligar o cadastro
   público, criar o primeiro admin (SETUP.md §2).
3. **Cloudflare Pages:** criar o projeto com as variáveis (DEPLOY.md §2).
4. **Pix:** informar a chave da conta da turma/escola nas Configurações e testar com app de banco.
5. **Conferência pós-publicação** (DEPLOY.md §4) e ensaio com a turma.

## 10. Limitações conhecidas

Pix confirmado manualmente; sem offline completo; clientes atualizam por consulta periódica; "Meus
pedidos" é por aparelho; PDF pela impressão do navegador; Supabase grátis pausa após 1 semana parado; limite
anti-abuso por IP (ajustável). Lista completa: [TEST_REPORT.md](TEST_REPORT.md#limitações-conhecidas).

## 11. Criar o administrador

Supabase → Authentication → Users → Add user (Auto Confirm) → SQL Editor:
`select public.bootstrap_first_admin('email@exemplo.com', 'Nome');` ([SETUP.md §2.5](SETUP.md#25-criar-o-primeiro-administrador)).

## 12. Cadastrar o primeiro evento

Login → **Configurações** (dados da escola, endereço público, Pix) → **Produtos e categorias** →
**Eventos → Novo evento** → adicionar produtos ao evento com preço, custo e estoque → **QR Codes e cartaz**.
Dica: monte o ensaio, depois use **Duplicar** para criar o evento da feira.

## 13. Iniciar as vendas

Evento em **Aberto** e marcado como **ativo** → financeiro **Abrir caixa** com o troco → TV em `/painel` →
cozinha em **Preparação** → balcão em **Pedidos/Venda no balcão** → pedido de teste → cartazes nas mesas.
([CHECKLIST_FEIRA.md](CHECKLIST_FEIRA.md))

## 14. Encerrar a feira

Entregar os últimos pedidos → **Fechar caixa** contando a gaveta → **Encerrar** evento → exportar CSVs e salvar o
**Relatório JEPP** em PDF → registrar sobras/perdas no estoque.

## 15. Recomendações de segurança e operação

- Nunca coloque a *secret key*/*service_role* no site, no GitHub ou em mensagens.
- Uma conta por aluno; tire os perfis depois da feira.
- Desligue o cadastro público no Supabase.
- Financeiro confirma Pix **só pelo extrato**, nunca pelo comprovante na tela do cliente.
- Abra o Supabase na véspera (evita a pausa do plano grátis).
- Tenha 4G de reserva e fichas numeradas impressas ([CONTINGENCIA.md](CONTINGENCIA.md)).
- Faça o ensaio com o evento de demonstração e **encerre a demonstração** antes da feira.
