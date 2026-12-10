# Instalação e configuração

Este guia tem duas partes: **(1)** rodar no computador para desenvolver e testar e **(2)** criar o banco real
no Supabase com o primeiro administrador. Para publicar o site, depois siga o [DEPLOY.md](DEPLOY.md).

Tudo usa planos gratuitos. Nenhum passo pede cartão de crédito.

---

## 1. Rodar no computador (desenvolvimento)

### 1.1 Pré-requisitos

- **Node.js 20 ou mais novo** (testado com 22). Baixe em <https://nodejs.org> (versão LTS).
- **Git** (<https://git-scm.com>).
- Um editor, por exemplo o VS Code.

```bash
git clone https://github.com/SEU-USUARIO/smartfood.git
cd smartfood
npm install
```

### 1.2 Apontar para um banco

O site precisa de um banco Supabase. Há dois caminhos:

**A) Usar o projeto real do Supabase (mais simples).** Faça a parte 2 deste guia e depois:

```bash
cp .env.example .env.local
```

Abra `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` com os valores da seção 2.3.
Depois rode `npm run dev` e abra <http://localhost:5173>.

> Dica: para não misturar testes com a feira, use o evento de **demonstração** (seção 2.6) enquanto desenvolve.

**B) Ambiente local completo, sem internet (usado nos testes automáticos).** Precisa de um
**PostgreSQL 15+** escutando em `127.0.0.1:54322` com usuário `postgres` sem senha (ou defina
`LOCAL_PG_URL`). Então:

```bash
node scripts/local-db.mjs --demo        # cria o banco "smartfood" com dados de demonstração
node scripts/local-api.mjs              # imita a API do Supabase em http://127.0.0.1:54321
```

O primeiro comando mostra os usuários **locais** de teste (ex.: `admin@smartfood.local`). Eles existem só
neste banco local e não devem ser recriados no Supabase real. O `.env.local` para esse modo usa
`VITE_SUPABASE_URL=http://127.0.0.1:54321` e a chave local que o `local-api.mjs` imprime ao iniciar.

Limitação: o ambiente local não imita **Realtime** (atualização instantânea) nem **Storage** (upload de
fotos). O site percebe isso e atualiza por consulta periódica a cada poucos segundos; fotos podem ser
informadas por endereço (URL).

> Alternativa: se você tiver Docker, o `supabase start` da CLI oficial sobe tudo localmente
> (`npx supabase start` e depois `npx supabase db reset`). Não foi possível testar esse caminho no ambiente
> em que o sistema foi construído.

### 1.3 Rodar os testes

```bash
npm run typecheck && npm run lint
npm run test:unit                      # não precisa de banco
npm run test:db                        # precisa do PostgreSQL local (1.2 B)
npx playwright install chromium        # uma vez
npm run test:e2e                       # sobe a API local e o site sozinho
node scripts/simulate-fair.mjs         # simulação completa da feira → docs/SIMULACAO.md
```

---

## 2. Supabase (banco de dados real)

### 2.1 Criar a conta e o projeto

1. Acesse <https://supabase.com> e clique em **Start your project**. Entre com sua conta do GitHub
   (ou e-mail). O plano **Free** não pede cartão.
2. Clique em **New project**.
   - **Name:** `smartfood`
   - **Database Password:** clique em *Generate a password* e **guarde num lugar seguro** (gerenciador de
     senhas). O site não usa essa senha; ela só serve para manutenção do banco.
   - **Region:** *South America (São Paulo)* — fica mais perto de Fortaleza.
   - Plano: **Free**.
3. Aguarde 1–2 minutos até o projeto ficar pronto.

### 2.2 Criar as tabelas e funções (uma vez)

1. No menu da esquerda, abra **SQL Editor** → **New query**.
2. Abra o arquivo [`supabase/setup_completo.sql`](../supabase/setup_completo.sql) deste repositório,
   copie **todo** o conteúdo, cole no editor e clique em **Run**.
3. O resultado esperado é *Success. No rows returned*. Se aparecer erro, copie a mensagem e consulte a
   seção 2.8.

O script pode ser executado de novo sem apagar dados (as instruções são idempotentes), mas não há
necessidade.

> Caminho alternativo para quem usa terminal: `npx supabase login`, `npx supabase link --project-ref SEU-REF`
> e `npx supabase db push` aplicam as migrations de `supabase/migrations/` uma a uma.

### 2.3 Pegar o endereço e a chave pública

Em **Project Settings → API Keys** (ou **Data API**, dependendo da versão do painel):

- **Project URL**: algo como `https://abcdefgh.supabase.co` → vai em `VITE_SUPABASE_URL`.
- **Publishable key** (`sb_publishable_...`) **ou**, na aba *Legacy API keys*, a chave **anon public** →
  vai em `VITE_SUPABASE_ANON_KEY`. Qualquer uma das duas funciona.

> ⚠️ **Nunca** use a **secret key** (`sb_secret_...`) nem a **service_role**. Elas ignoram toda a
> segurança e não podem ir para o site, para o GitHub nem para mensagens.

### 2.4 Proteger o login (desligar cadastro público)

1. **Authentication → Sign In / Providers** (em versões antigas: *Authentication → Settings*).
2. Desligue **Allow new users to sign up** e salve.
3. Em **Email**, mantenha o provedor ativo (a equipe entra com e-mail e senha).

Mesmo que alguém consiga criar uma conta, ela não terá perfil e não verá nada no painel. Desligar o
cadastro é uma segunda camada de proteção.

### 2.5 Criar o primeiro administrador

1. **Authentication → Users → Add user → Create new user**.
2. Informe o e-mail do professor/responsável e uma senha forte, marque **Auto Confirm User** e clique em
   **Create user**.
3. Volte ao **SQL Editor**, rode (trocando o e-mail e o nome):

   ```sql
   select public.bootstrap_first_admin('professor@exemplo.com', 'Nome do Professor');
   ```

   Resposta esperada: `OK: professor@exemplo.com agora é administrador.`

Essa função só pode ser executada pelo painel do Supabase (SQL Editor); o site não tem acesso a ela.
Os demais integrantes são criados do mesmo jeito (passos 1–2) e recebem perfis pela tela **Usuários** do
SmartFood — veja o [manual do administrador](MANUAL_ADMINISTRADOR.md#usuários-e-perfis).

### 2.6 Dados de demonstração (opcional)

Para treinar a turma sem misturar com a feira real, entre no SmartFood como administrador e, em
**Eventos**, clique em **Criar demonstração**. Isso cria o evento *Demonstração* (marcado com a faixa
"MODO DEMONSTRAÇÃO") com 8 produtos de exemplo. Pelo SQL Editor o equivalente é
`select public._seed_demo();` (arquivo `supabase/seed_demo.sql`).

Os números do evento de demonstração **nunca** entram nos relatórios de outros eventos. Antes da feira,
use **Encerrar demonstração**.

### 2.7 Verificações rápidas

- **Storage → Buckets**: deve existir `product-images` (público, até 2 MB, só imagens). Só administradores
  enviam arquivos.
- **Database → Publications → supabase_realtime**: as tabelas `orders` e `event_products` devem estar
  marcadas (o script já faz isso). É o que permite a atualização instantânea do painel da equipe.
- **Authentication → URL Configuration**: depois de publicar o site, coloque o endereço público
  (ex.: `https://smartfood.pages.dev`) em **Site URL**.

### 2.8 Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| Site mostra a tela de configuração pendente | `.env.local`/variáveis do Cloudflare vazias | Preencha URL e chave pública e faça novo build |
| Login funciona mas aparece "sem perfil" | Usuário sem perfil no SmartFood | Rode `bootstrap_first_admin` (primeiro) ou dê perfis em **Usuários** |
| `Usuário ... não existe` ao rodar o bootstrap | E-mail diferente do criado em Users | Confira o e-mail em Authentication → Users |
| `permission denied for function ...` no site | Script SQL não foi rodado por inteiro | Rode `setup_completo.sql` de novo, inteiro |
| Projeto "Paused" | Plano gratuito pausa após ~7 dias sem uso | Abra o painel do Supabase e clique em **Restore**; faça isso dias antes da feira |
