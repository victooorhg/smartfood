# Plano de contingência

O objetivo é **nunca parar de vender** e **nunca perder o controle do dinheiro e do estoque**.

## Resumo rápido

| Problema | Primeira ação |
|---|---|
| Internet caiu para todos | Modo papel (abaixo) |
| Internet só de clientes ruim | Clientes compram no balcão; equipe usa 4G |
| Site fora do ar | Conferir Supabase *Paused* → *Restore*; enquanto isso, modo papel |
| Pix não cai / banco fora | Aceitar só dinheiro; desligar Pix em Configurações |
| Fila muito grande | **Pausar** o evento; atender pelo balcão |
| Clientes veem "Muitos pedidos ao mesmo tempo" | Configurações → aumentar *Limite de pedidos online por minuto* |
| Produto acabou | Estoque → Correção para zero (aparece Esgotado) |
| Celular da equipe descarregou | Entrar com a mesma conta em outro aparelho |
| Senha esquecida | Administrador redefine em Supabase → Authentication → Users |
| TV/painel parou | Recarregar `/painel`; chamar senhas em voz alta |

## Modo papel (sem internet)

### Preparação (antes da feira)

Imprima **fichas numeradas** começando em **F-001** (use números que não se confundem com as senhas do
sistema). Cada ficha tem duas partes (canhoto e via do cliente):

```
┌──────────────────────────────┬──────────────────────┐
│ FICHA F-001       hora: ____ │ FICHA F-001          │
│ itens: ____________________  │ Guarde para retirar  │
│ _____________________________│                      │
│ total: R$ _____              │                      │
│ ( ) dinheiro  ( ) Pix        │                      │
│ pago? ( )   entregue? ( )    │                      │
└──────────────────────────────┴──────────────────────┘
```

### Durante a queda

1. O balcão anota os itens na ficha, cobra (dinheiro, ou Pix conferido no extrato quando o celular do
   responsável tiver 4G) e entrega a via do cliente.
2. A cozinha prepara pela ficha (canhoto) e chama **"Ficha F-001"**.
3. Guarde os canhotos **em ordem**, num envelope "NÃO LANÇADOS".
4. Use o estoque físico: quando um produto acabar, risque-o do cartaz.

### Quando a internet voltar — lançamento sem duplicar

Para cada canhoto, **em ordem**:

1. **Venda no balcão** → lance os mesmos itens.
2. Em **Observação**, escreva `ficha F-001` (o número do canhoto).
3. Se já foi pago, deixe **Pagamento já recebido** ligado (forma correta: Pix ou dinheiro).
4. Finalize. Depois, no quadro **Pedidos**, passe o pedido para **Pronto** e **Entregue** (ele já foi
   entregue de verdade). O administrador consegue fazer as duas etapas; senão, cozinha e atendimento.
5. Escreva no canhoto o número do pedido do sistema e mova-o para o envelope "LANÇADOS".

Por que não duplica:
- Cada canhoto só sai do envelope "NÃO LANÇADOS" depois de lançado, e recebe o número do sistema.
- Se a tela travar ao finalizar, **não lance de novo**: procure em **Pedidos** digitando `F-001` na busca (ela
  procura também na observação).
  O sistema também usa uma chave única por envio, então um clique repetido por falha de rede não cria dois
  pedidos.
- No fechamento, a contagem de canhotos "LANÇADOS" deve bater com os pedidos com observação `ficha`.

O estoque é descontado no lançamento. Se algum produto ficar negativo na conta (porque o papel vendeu mais
que o sistema tinha registrado), o sistema recusa: faça uma **Correção** de estoque com a justificativa
"contagem física pós-queda" e lance de novo.

### Caixa durante a queda

O dinheiro continua na mesma gaveta. No fechamento, o valor esperado do sistema já incluirá as fichas
lançadas como dinheiro. Se faltar lançar alguma, a diferença aparece — por isso lance todas **antes** de
fechar o caixa.

## Pix

O SmartFood **não** confirma pagamentos automaticamente: o financeiro confere o extrato. Se o app do banco
cair, ou o Pix demorar a compensar:
- Pare de aceitar Pix (Configurações → desligar *Aceitar Pix*, ou desligar no evento).
- Pedido feito com Pix que o cliente prefere pagar em dinheiro: cancele o pedido Pix não pago (o estoque
  volta) e refaça como dinheiro na **Venda no balcão**.

## Supabase pausado

No plano gratuito o projeto pausa depois de uma semana sem uso. Abra <https://supabase.com/dashboard>, entre no
projeto e clique em **Restore project**. Leva alguns minutos. **Prevenção:** abra o site e o painel na
véspera e no dia anterior ao ensaio.

## Contatos do dia

| Função | Nome | Telefone |
|---|---|---|
| Professor responsável | | |
| Dono da conta Pix | | |
| Quem administra o Supabase | | |
