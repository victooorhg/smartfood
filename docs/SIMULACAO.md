# Simulação de uso real — resultado

Gerado automaticamente por `node scripts/simulate-fair.mjs` em 10/12/2026, 14:52:37 (horário de Fortaleza).

Ambiente: PostgreSQL 16 local com as migrations reais + gateway local que imita o Supabase (PostgREST/GoTrue),
acessado pelo mesmo cliente `@supabase/supabase-js` usado no app. Cada "cliente" usa um IP diferente.

| # | Etapa | Resultado | Detalhes |
|---|---|---|---|
| 1 | Administrador cria o evento "Feira JEPP 2026" | ✅ aprovado |  |
| 2 | Cadastra 5 produtos com preço, custo e estoque | ✅ aprovado |  |
| 3 | Abre os pedidos; o link principal mostra o cardápio | ✅ aprovado | 5 produtos visíveis |
| 4 | QR Code do cardápio aponta para o endereço público real | ✅ aprovado | https://smartfood.pages.dev/e/feira-jepp-2026 |
| 5 | Três clientes fazem pedidos ao mesmo tempo | ✅ aprovado | senhas 1, 2, 3; totais 12.5, 9, 13 |
| 6 | Operador registra uma venda presencial já paga | ✅ aprovado | senha 4 |
| 7 | Financeiro abre o caixa (R$ 50,00) e confirma 2 pagamentos | ✅ aprovado |  |
| 8 | Preparação vê 3 pedidos pagos na fila, sem valores financeiros | ✅ aprovado |  |
| 9 | Pedido não pago é bloqueado no preparo | ✅ aprovado | Não é possível mudar o pedido nº 3 de "aguardando_pagamento" para "em_preparacao". Atualize a tela. |
| 10 | Painel público exibe as 3 senhas prontas, sem nomes nem valores | ✅ aprovado | prontos: 4, 2, 1 |
| 11 | Atendimento confirma as 3 entregas | ✅ aprovado |  |
| 12 | Cliente 1 avalia o atendimento (5/5/4/5/5) | ✅ aprovado |  |
| 13 | Pedido pendente é cancelado e o estoque volta automaticamente | ✅ aprovado | Suco natural: 27 → 29 |
| 14 | Duas compras simultâneas da última unidade: só uma é aceita, estoque fica em 0 | ✅ aprovado | aceita (senha 5) / recusada: Estoque insuficiente de Bolo de pote. Restam 0 unidade(s). |
| 15 | Financeiro fecha o caixa sem diferença | ✅ aprovado | esperado R$ 59.00 |
| 16 | Administrador encerra o evento; novos pedidos são bloqueados | ✅ aprovado |  |
| 17 | Relatório financeiro confere com os pedidos | ✅ aprovado | receita líquida R$ 27.50, CMV R$ 10.70, lucro bruto R$ 16.80, margem 61.1%, ticket médio R$ 9.17, avaliação 5 |
| 18 | Relatório de vendas exportável gerado | ✅ aprovado | 5 pedidos (3 entregues, 1 cancelado, 1 pendente da disputa) |

**Resumo:** 18 de 18 etapas aprovadas.
