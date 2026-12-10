# Manual do administrador

Para o professor ou aluno responsável pelo SmartFood. Acesse **`/login`** no site (ex.
`https://smartfood.pages.dev/login`) com o e-mail e a senha criados no Supabase.

## Perfis

| Perfil | Pode |
|---|---|
| **Administrador** | tudo: eventos, produtos, estoque, preços, usuários, configurações, QR Codes, histórico de ações, liberar preparo sem pagamento |
| **Financeiro** | painel com indicadores, confirmar pagamentos, caixa, despesas, cancelamentos com estorno, relatórios e avaliações |
| **Preparação** | fila de preparo e mudar pedido para "em preparação" e "pronto". **Não vê valores** |
| **Atendimento** | quadro de pedidos, venda no balcão, entregar pedidos prontos (e já pagos) |

Uma pessoa pode ter mais de um perfil. Conta sem perfil não acessa nada.

## Usuários e perfis

1. Supabase → **Authentication → Users → Add user → Create new user**: e-mail, senha e **Auto Confirm User**.
2. SmartFood → **Usuários** → escolha a pessoa → marque os perfis → **Salvar**.
3. Para tirar o acesso de alguém, desmarque os perfis ou desative a conta. O sistema não deixa remover o
   último administrador nem o seu próprio perfil de administrador.

Dica: crie contas individuais (uma por aluno). Assim o histórico de ações mostra quem fez cada coisa.

## Antes da feira

### 1. Configurações gerais

**Configurações**: nome, slogan, escola, turma, logotipo, texto da página Sobre, **endereço público do site**
(usado nos QR Codes), **Pix** (chave, nome do recebedor até 25 letras, cidade até 15 letras), aceitar
dinheiro, máximo de itens por pedido e limite de pedidos por minuto.

**Teste do Pix:** depois de salvar, use o QR de teste e escaneie com o app do banco. Confira o nome do
recebedor e o valor. **Não conclua** o pagamento. Se o banco recusar a chave, use a alternativa "QR Code Pix
pronto do banco" (gerado no app do banco, sem valor) — nesse caso o cliente digita o valor.

### 2. Evento

**Eventos → Novo evento**: nome, data, local, cores, mensagem de boas-vindas, prazo para pagamento de
pedidos online (reserva), formas de pagamento aceitas.

Estados do evento:

| Estado | Cardápio | Pedidos |
|---|---|---|
| Rascunho | não aparece | não aceita |
| Aberto | aparece | aceita |
| Pausado | aparece com aviso | não aceita novos (os em andamento continuam) |
| Encerrado | não aparece | não aceita; relatórios ficam guardados |

**Evento ativo** é o que abre no endereço principal (`/`). Cada evento tem seu próprio link `/e/nome-do-evento`.

Use **Duplicar** para criar a feira a partir de um ensaio: copia produtos, preços, custos e cores, mas **não**
copia pedidos, caixa nem relatórios.

### 3. Produtos

**Produtos e categorias**: crie categorias e produtos (nome, descrição, foto, ingredientes/alergênicos,
categoria). O produto é do catálogo; para vender num evento, adicione-o ao evento com **preço, preço
promocional (opcional), custo unitário, estoque inicial, estoque mínimo, limite por pedido, destaque e
visibilidade**.

O **custo unitário** é o quanto cada unidade custou para a turma. Ele é usado no cálculo do lucro (CMV).

### 4. Estoque

**Estoque**: veja disponível, reservado/vendido e mínimo. Use **Reposição** (chegou mais mercadoria) ou
**Correção** (contagem física diferente, produto que estragou ou caiu; use número negativo para retirar e
escreva a justificativa). Toda mudança fica registrada com motivo e responsável.

Como funciona:
- O estoque é **reservado no momento do pedido**. Se o pedido for cancelado, ou expirar sem pagamento, volta
  automaticamente (uma única vez).
- O estoque nunca fica negativo. Se dois clientes disputarem a última unidade, só um consegue.
- Produto com estoque zero aparece como **Esgotado**.

### 5. QR Codes e cartaz

**QR Codes e cartaz**: QR do cardápio (para as mesas e a fila), QR do painel público (para a TV) e um cartaz
pronto para imprimir. Confira que o endereço embaixo do QR é o endereço público real, e não `localhost`.

### 6. Treinamento

Crie a **Demonstração** em **Eventos** e deixe a turma praticar todos os papéis (ver
[MANUAL_ALUNOS.md](MANUAL_ALUNOS.md)). Antes da feira, clique em **Encerrar demonstração**.

## Durante a feira

- **Abrir** o evento em **Eventos** (estado *Aberto*).
- O financeiro **abre o caixa** com o valor do troco em **Financeiro e caixa**.
- Acompanhe pelo **Painel** (vendas, pedidos por status, estoque baixo).
- Se precisar parar de receber pedidos (fila grande, falta de produto), **Pausar** o evento.
- **Preparo sem pagamento**: por regra, só pedidos pagos vão para a cozinha. Em caso excepcional (ex.:
  professor vai pagar depois), abra o pedido e use **Liberar preparo sem pagamento**, com o motivo. Fica
  registrado no histórico com o seu nome. A entrega continua exigindo pagamento.
- **Cancelamento**: pedido não pago pode ser cancelado pelo atendimento/financeiro; pedido **pago** só pelo
  financeiro, registrando o **estorno**. O sistema só registra: a devolução do dinheiro ou do Pix
  é feita por vocês. O estoque volta sozinho se o pedido ainda não tinha ido para o preparo; se já foi
  preparado, os produtos não voltam (foram usados).

## Depois da feira

1. Financeiro **fecha o caixa** contando o dinheiro. O sistema mostra o esperado e a diferença.
2. **Encerrar** o evento.
3. **Relatórios**: filtros por período, exportação **CSV** (abre no Excel) de vendas, produtos, estoque,
   movimentações, pagamentos, despesas, avaliações, atendimento e caixa. Use **Imprimir/PDF** para salvar
   em PDF.
4. **Relatório JEPP**: resumo pronto para a apresentação (faturamento, custos, lucro, margem, mais vendidos,
   avaliações, aprendizados). Imprima ou salve em PDF.

### Como os números são calculados

| Indicador | Fórmula |
|---|---|
| Receita líquida | pagamentos confirmados − estornos |
| CMV | soma de (custo unitário × quantidade) dos itens vendidos e não estornados |
| Lucro bruto | receita líquida − CMV |
| Resultado | lucro bruto − despesas adicionais |
| Margem | resultado ÷ receita líquida |
| Ticket médio | receita líquida ÷ número de pedidos pagos |

Despesas marcadas como **investimento** (ex.: compra dos ingredientes já contada no custo unitário) aparecem
no relatório, mas não são subtraídas de novo, para não contar o mesmo gasto duas vezes.

Preços e custos ficam "congelados" em cada pedido: alterar um preço depois não muda vendas antigas.

## Histórico de ações

**Histórico de ações** mostra quem confirmou pagamentos, cancelou, ajustou estoque, mudou preços, deu
perfis etc. Os registros não podem ser apagados.

## Privacidade

O sistema só guarda o nome/apelido que o cliente quiser informar. Não peça CPF, telefone ou e-mail. O painel
público mostra apenas senhas.
