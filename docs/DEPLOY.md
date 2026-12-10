# Publicação (GitHub + Cloudflare Pages)

Resultado final: um endereço como `https://smartfood.pages.dev`, com HTTPS, que atualiza sozinho a cada
`git push`. Tudo no plano gratuito, sem cartão.

Pré-requisito: banco do Supabase criado e primeiro administrador configurado ([SETUP.md](SETUP.md), parte 2).

---

## 1. GitHub

1. Crie uma conta em <https://github.com> (se ainda não tiver).
2. Clique em **+ → New repository**. Nome: `smartfood`. Deixe **Private** (recomendado) e **não** marque
   README/.gitignore (o projeto já tem). Clique em **Create repository**.
3. No computador, dentro da pasta do projeto:

   ```bash
   git remote add origin https://github.com/SEU-USUARIO/smartfood.git
   git push -u origin main
   ```

Antes do primeiro push, confira que nenhum segredo vai junto:

```bash
git status --ignored | grep .env     # .env.local deve aparecer como IGNORADO
git grep -n "service_role\|sb_secret_" # não deve encontrar chaves reais
```

O `.gitignore` já bloqueia `.env`, `.env.local` e semelhantes. Só o `.env.example` (sem valores reais) vai
para o GitHub.

---

## 2. Cloudflare (Workers com arquivos estáticos)

> **Como está publicado hoje (10/12/2026):** Worker `smartfood` ligado ao GitHub (Workers & Pages → Create →
> Import a repository), endereço `https://smartfood.vhugo7930.workers.dev`. O arquivo `wrangler.jsonc` diz ao
> Cloudflare para enviar a pasta `dist/` e abrir o `index.html` em qualquer rota do app. Os valores públicos do
> Supabase ficam em `.env.production` (só URL e *publishable key*, nunca segredos). Build: `npm run build`;
> deploy: `npx wrangler deploy`. Cada `git push` na `main` publica de novo.
>
> O passo a passo abaixo (Cloudflare **Pages**) continua válido como alternativa.


1. Crie uma conta gratuita em <https://dash.cloudflare.com/sign-up> e confirme o e-mail.
2. No painel: **Workers & Pages → Create application**. Escolha a aba/opção **Pages** (se a tela abrir em
   *Workers*, procure o link *"Looking to deploy Pages? Get started"*) → **Import an existing Git repository**.
3. Clique em **Connect GitHub**, autorize o Cloudflare **apenas** no repositório `smartfood` e selecione-o.
4. Configuração do build:

   | Campo | Valor |
   |---|---|
   | Project name | `smartfood` (vira `smartfood.pages.dev`; se estiver ocupado, escolha outro, ex. `smartfood-hgj`) |
   | Production branch | `main` |
   | Framework preset | `React (Vite)` ou `None` |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

5. Em **Environment variables (advanced)**, adicione (tipo *Text*, não precisa ser *Secret*, pois são públicas):

   | Nome | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL do Supabase (ex. `https://abcdefgh.supabase.co`) |
   | `VITE_SUPABASE_ANON_KEY` | Publishable key (`sb_publishable_...`) ou anon public |
   | `VITE_PUBLIC_BASE_URL` | o endereço final, ex. `https://smartfood.pages.dev` |
   | `NODE_VERSION` | `22` |

   > ⚠️ Nunca cadastre aqui a *secret key* / *service_role*.

6. Clique em **Save and Deploy**. O primeiro build leva 1–3 minutos.
7. Abra o endereço mostrado. Deve aparecer o cardápio (ou a mensagem "nenhum evento aberto", se ainda não
   houver evento aberto).

O projeto já inclui:

- `wrangler.jsonc` (`not_found_handling: single-page-application`) — faz as rotas do app (ex. `/pedido/...`, `/equipe`) funcionarem ao recarregar a página. No Pages, o mesmo efeito vem sozinho quando não há `404.html`;
- `public/_headers` — cabeçalhos de segurança (CSP permitindo só o próprio site e `*.supabase.co`).

### Variáveis alteradas depois?

Variáveis `VITE_*` entram no site **no momento do build**. Se mudar alguma, vá em
**Deployments → ⋯ → Retry deployment** (ou faça um novo push).

---

## 3. Ligar o Supabase ao endereço publicado

1. Supabase → **Authentication → URL Configuration → Site URL**: `https://smartfood.pages.dev`.
2. No SmartFood, entre como administrador → **Configurações** → **Endereço público do site**: o mesmo
   endereço. É ele que vai dentro dos QR Codes.
3. Ainda em **Configurações**, preencha a **chave Pix**, o **nome do recebedor** e a **cidade** e use o
   botão de **teste do Pix** para escanear com o app do banco (sem concluir o pagamento).

---

## 4. Conferência após publicar

Faça no celular, com 4G (fora do Wi-Fi da escola):

- [ ] O cardápio abre pelo QR Code impresso.
- [ ] Um pedido de teste mostra o Pix com o valor certo e o nome correto do recebedor no app do banco.
- [ ] Em outro aparelho logado como financeiro, o pedido aparece **sem recarregar a página** (Realtime).
- [ ] Recarregar a página do pedido (F5) não dá erro 404.
- [ ] Login da equipe funciona; uma conta sem perfil não vê nada.
- [ ] Upload de foto de produto funciona (Storage).

Depois, cancele os pedidos de teste ou use um evento separado de ensaio.

---

## 5. Limites do plano gratuito (o que importa para a feira)

| Serviço | Limite gratuito | Impacto numa feira escolar |
|---|---|---|
| Supabase banco | 500 MB | Milhares de pedidos ocupam poucos MB |
| Supabase Storage | 1 GB | Fotos são reduzidas no navegador antes do envio (máx. 2 MB cada) |
| Supabase tráfego | 5 GB/mês | Suficiente; o cardápio é leve |
| Supabase Realtime | 200 conexões simultâneas | Usado só pela equipe; clientes usam consulta periódica |
| Supabase pausa | Projeto pausa após 1 semana sem uso | **Abra o painel/site na véspera**; se estiver *Paused*, clique em *Restore* |
| Supabase projetos | 2 ativos por conta | Use 1 para o SmartFood |
| Cloudflare Pages | 500 builds/mês; tráfego de site estático sem cobrança | Sem impacto |

Limites consultados em dezembro/2026 em <https://supabase.com/pricing> e na documentação do Cloudflare.
Eles podem mudar; confira antes da feira.

---

## 6. Domínio próprio (opcional)

Não é necessário. Se a escola tiver um domínio, em **Pages → Custom domains** é possível apontá-lo. Depois
atualize o **Endereço público** nas Configurações e o **Site URL** do Supabase, e reimprima os QR Codes.

## 7. Atualizar o site

Qualquer `git push` na branch `main` publica uma nova versão em ~2 minutos. Para reverter, em
**Deployments** escolha uma versão anterior → **Rollback to this deployment**.

Mudanças no banco: crie uma nova migration em `supabase/migrations/`, rode `npm run build:sql` e aplique só o
arquivo novo no SQL Editor (ou `npx supabase db push`).
