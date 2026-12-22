# Deploy do backend do Prospec (gr10.com.br/prospec/api)

Roteiro para o Claude que cuida da VPS (Debian, Caddy, Docker) e para o Gabriel.
Cada passo diz onde é feito: **[Supabase]** no painel do Supabase, **[VPS]** no servidor, **[GitHub]** no repositório.

## O que muda

Hoje o navegador fala direto com o Supabase, com a chave pública (anon) no `index.html` e login por link no e-mail.
Depois deste PR:

```
navegador ──► Caddy (gr10.com.br) ──► Authelia (senha + Face ID)
                │
                ├─ /prospec/        → index.html (sem chave nenhuma)
                └─ /prospec/api/*   → prospec-api (127.0.0.1:8083) ──► Supabase (chave de serviço, só no .env)
                                                                    └─► Edge Functions (segredo compartilhado)
```

- O front só chama `api/...` (caminho relativo). Não carrega mais o supabase-js.
- O backend (`server/`) só aceita pedidos com o cabeçalho `Remote-User` (que o Caddy repassa depois do login),
  recusa gravações de outros sites e expõe só as operações que o front usa.
- No fim (passo 4), o banco é travado: a chave anon antiga não lê nem grava mais nada.

## Ordem (não pule nem inverta)

| # | Onde | O quê | O app atual continua funcionando? |
|---|------|-------|-----------------------------------|
| 0 | Supabase | Migração compatível, chave de serviço, segredos e Edge Functions novas | Sim |
| 1 | VPS | Subir o container `prospec-api` e o bloco do Caddy | Sim |
| 2 | GitHub | Merge do PR (a VPS copia o `index.html` novo em até 5 min) | Passa a usar o backend |
| 3 | Navegador | Testar o app | — |
| 4 | Supabase | Travar o banco (`..._travar_rls_APLICAR_DEPOIS.sql`) e desligar o login antigo | O app antigo para de vez |
| 5 | Supabase | Trocar (girar) as chaves que ficaram públicas | — |

Se o `index.html` novo entrar no main antes do passo 1, o app quebra em até 5 minutos.

---

## Passo 0. Preparar o Supabase **[Supabase]**

Projeto: `prospeccao-imobiliaria` (ref `uzwgtopkozvnkpihyrow`).

### 0.1 Aplicar a migração compatível
SQL Editor → cole e rode `supabase/migrations/20261201_backend_sem_login.sql` (do branch do PR).
O Supabase pode avisar "destructive operations": é esperado (troca a assinatura de 3 funções). O app atual continua funcionando.

### 0.2 Descobrir o `PROSPEC_USER_ID`
SQL Editor:
```sql
select id, email from auth.users;
```
Use o `id` do Gabriel (é o dono dos leads, da organização e das indicações).

### 0.3 Criar a chave de serviço do backend
Project Settings → API Keys → **Secret keys** → criar uma chave nova chamada `prospec-api` (começa com `sb_secret_`).
Ela vai em `SUPABASE_SERVICE_KEY` no `.env` da VPS e em `PROSPEC_SERVICE_KEY` nas Edge Functions.
(Também funciona com a `service_role` antiga, mas a chave nova permite desligar as chaves antigas no passo 5.)

### 0.4 Gerar o segredo compartilhado
Na VPS: `openssl rand -hex 32`. Esse valor é o `PROSPEC_FN_SECRET`, igual nos dois lados.

### 0.5 Segredos das Edge Functions
Edge Functions → Secrets (ou `supabase secrets set ... --project-ref uzwgtopkozvnkpihyrow`):

| Nome | Valor |
|------|-------|
| `PROSPEC_FN_SECRET` | o segredo do 0.4 |
| `PROSPEC_USER_ID` | o UUID do 0.2 (durante a transição, só esse usuário passa pelo login antigo) |
| `PROSPEC_SERVICE_KEY` | a chave `sb_secret_...` do 0.3 |

(`GOOGLE_MAPS_KEY` já existe. Não mexa.)

### 0.6 Publicar as 4 Edge Functions do branch
`geocode`, `places-search`, `place-reviews`, `route-plan`, código em `supabase/functions/<nome>/index.ts` do branch do PR.

- Pelo painel: Edge Functions → função → Code → colar → **Deploy**.
- Pela CLI (precisa de `SUPABASE_ACCESS_TOKEN`):
  `supabase functions deploy <nome> --project-ref uzwgtopkozvnkpihyrow --no-verify-jwt`

**Verify JWT desligado** nas 4 funções: a chave nova (`sb_secret_`) não é um JWT e o portão do Supabase a recusaria.
Isso não abre as funções: cada uma confere sozinha o segredo compartilhado (backend) ou o login do Gabriel (app antigo, só até o passo 4). A chave anon sozinha recebe 401.

---

## Passo 1. Subir o backend **[VPS]**

### 1.1 Arquivos
O código fica em `server/` no repositório (Node 22, sem dependências npm). Sugestão de pasta: `/opt/prospec-api`.
```bash
sudo mkdir -p /opt/prospec-api && cd /opt/prospec-api
sudo git clone --branch claude/practical-fermat-2gao78 https://github.com/goreis10/prospec.imob.git repo
# depois do merge (passo 2): cd repo && git checkout main && git pull
```
A VPS continua copiando só o `index.html` para o site. O backend é uma cópia à parte do repositório.

### 1.2 `.env` (nunca no repositório)
`/opt/prospec-api/.env`, com `chmod 600`:
```ini
SUPABASE_URL=https://uzwgtopkozvnkpihyrow.supabase.co
SUPABASE_SERVICE_KEY=sb_secret_...          # passo 0.3
PROSPEC_USER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx   # passo 0.2
PROSPEC_FN_SECRET=...                        # passo 0.4
PROSPEC_ORIGIN=https://gr10.com.br
PROSPEC_REMOTE_USER=gabriel
```

| Variável | Obrigatória | Para quê |
|----------|-------------|----------|
| `SUPABASE_URL` | sim | Endereço do projeto |
| `SUPABASE_SERVICE_KEY` | sim | Chave de serviço (`sb_secret_...` ou `service_role`). Acesso total ao banco |
| `PROSPEC_USER_ID` | sim | UUID do Gabriel em `auth.users` (organização, perfil, autor do histórico) |
| `PROSPEC_FN_SECRET` | sim | Segredo compartilhado com as Edge Functions |
| `PROSPEC_ORIGIN` | não (padrão `https://gr10.com.br`) | Gravações (POST/PUT/PATCH/DELETE) de outra origem são recusadas |
| `PROSPEC_REMOTE_USER` | não (vazio = qualquer usuário logado) | Exige este valor no `Remote-User` |
| `PORT` | não (padrão `8083`) | Porta dentro do container |

### 1.3 `compose.yml`
`/opt/prospec-api/compose.yml`:
```yaml
services:
  prospec-api:
    build: ./repo/server
    image: prospec-api:latest
    container_name: prospec-api
    restart: unless-stopped
    env_file: .env
    user: "1000:1000"
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 128m
    ports:
      - "127.0.0.1:8083:8083"
    healthcheck:
      test: ["CMD-SHELL", "wget -q -O- --header \"Remote-User: $${PROSPEC_REMOTE_USER:-healthcheck}\" http://127.0.0.1:8083/api/saude | grep -q '\"ok\":true'"]
      interval: 5m
      timeout: 10s
      retries: 3
```
```bash
cd /opt/prospec-api && docker compose up -d --build
docker logs prospec-api            # deve mostrar: Prospec API ouvindo em 0.0.0.0:8083
```

### 1.4 Testar o container (direto, sem Caddy)
```bash
curl -s -w ' [%{http_code}]\n' http://127.0.0.1:8083/api/saude
# esperado: {"erro":"Faça login no gr10.com.br"} [401]
curl -s -w ' [%{http_code}]\n' -H 'Remote-User: gabriel' http://127.0.0.1:8083/api/saude
# esperado: {"ok":true,"supabase":true} [200]
#  "supabase":false → confira SUPABASE_URL, SUPABASE_SERVICE_KEY e PROSPEC_USER_ID (o erro aparece no JSON)
curl -s -w ' [%{http_code}]\n' -X POST -H 'Remote-User: gabriel' -H 'Origin: https://outro-site.com' \
  -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:8083/api/leads
# esperado: {"erro":"Pedido de outra origem"} [403]
```

### 1.5 Caddy
Dentro do site `gr10.com.br`, que já tem o `forward_auth` do Authelia:
```caddyfile
handle_path /prospec/api/* {
    reverse_proxy 127.0.0.1:8083
}
```
- `handle_path` tira o `/prospec`: o backend recebe `/api/...`.
- O `forward_auth` precisa valer para esse caminho, com `copy_headers Remote-User Remote-Groups Remote-Email Remote-Name`.
- Se o `/prospec/` é servido por outro `handle`/`handle_path`, este bloco tem de ganhar dele. Teste com o 1.6. Se o teste devolver o HTML do app em vez de JSON, ponha os dois dentro de um `route`, com a API primeiro.
- Use Caddy 2.6 ou mais novo (o `forward_auth` apaga os cabeçalhos `Remote-*` que o próprio visitante tentar mandar).

`caddy validate` e depois `caddy reload` (ou o equivalente no container do Caddy).

### 1.6 Testar pelo Caddy
```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://gr10.com.br/prospec/api/saude
# esperado: 302 para o login do Authelia (ou 401). Nunca 200.
curl -s -o /dev/null -w '%{http_code}\n' -H 'Remote-User: gabriel' https://gr10.com.br/prospec/api/saude
# esperado: também 302/401. Mandar o cabeçalho de fora não pode furar o login.
```
No navegador, logado no gr10: `https://gr10.com.br/prospec/api/saude` → `{"ok":true,"supabase":true}`.

---

## Passo 2. Merge do PR **[GitHub]**
Só depois do passo 1 testado. Em até 5 minutos a VPS copia o `index.html` novo.
Depois do merge, aponte a cópia do backend para o main: `cd /opt/prospec-api/repo && git checkout main && git pull`.

## Passo 3. Testar o app **[navegador]**
Em `https://gr10.com.br/prospec/` (recarregue com Ctrl+Shift+R):
1. O app abre direto, sem pedir e-mail. Configurações → Sobre mostra **2.0**.
2. Configurações mostra "Conectado como gabriel@...". O botão **Sair** leva a `/auth/logout`.
3. Funil: abrir uma ficha, salvar uma anotação, registrar um contato.
4. Busca: uma busca (gasta 1 consulta). O painel do cabeçalho conta 🔍 +1 em até alguns segundos.
5. Rota do dia: montar uma rota (gasta 1 consulta).
6. `docker logs prospec-api` não mostra erros 5xx.

Se algo falhar: `docker logs prospec-api` e o console do navegador (F12). O app antigo ainda funciona até o passo 4, então dá para voltar (veja "Voltar atrás").

## Passo 4. Travar o banco **[Supabase]**
Só depois do passo 3 aprovado.
1. SQL Editor → rode `supabase/migrations/20261201_travar_rls_APLICAR_DEPOIS.sql`.
   Tira de `anon` e `authenticated` todo acesso a tabelas, sequências e funções. Fica só a chave de serviço.
2. Edge Functions → Secrets → `PROSPEC_SO_BACKEND=true` (as funções passam a aceitar só o backend).
3. Authentication → Sign In / Providers: desligue **Allow new users to sign up** e o provedor **Email** (o link mágico).
4. Repita rapidamente o passo 3.

Por que só agora: até aqui, o app antigo (login por e-mail) era a rede de segurança. Depois disto ele para de funcionar de vez, e quem tiver a chave anon antiga não lê nem grava nada.

## Passo 5. Trocar as chaves que ficaram públicas **[Supabase]**
A chave anon esteve no `index.html` publicado (inclusive nos deploys antigos da Netlify) e no histórico do Git (`index.html` e `README.md`).
Depois do passo 4 ela já não abre nada, mas o certo é aposentá-la:
1. Confirme que o backend usa a chave nova (`sb_secret_...`) e que a Edge Function tem o secret `PROSPEC_SERVICE_KEY`.
   Sem isso, desligar as chaves antigas derruba as funções, porque a `SUPABASE_SERVICE_ROLE_KEY` padrão delas é a antiga.
2. Project Settings → API Keys → **Legacy API keys** → desligue as chaves antigas (anon e service_role).
3. Na aba de chaves novas, apague a **publishable key** existente (o front não usa nenhuma) e crie outra só se algo além do Prospec precisar.
4. Teste o passo 3 de novo.

Alternativa, se preferir continuar nas chaves antigas: gerar um novo JWT secret (troca anon e service_role juntas e derruba as sessões). Nesse caso, atualize `SUPABASE_SERVICE_KEY` no `.env` e rode `docker compose up -d`.

---

## Voltar atrás
- **Antes do passo 4:** reverta o merge no GitHub (`git revert`). A VPS volta a servir o `index.html` antigo em até 5 min, com o login por e-mail. O container pode continuar no ar sem problema.
- **Depois do passo 4:** além de reverter o merge, devolva o acesso ao usuário logado no SQL Editor:
  ```sql
  grant all on all tables in schema public to authenticated;
  grant usage, select on all sequences in schema public to authenticated;
  grant execute on all functions in schema public to authenticated;
  grant execute on all functions in schema privado to authenticated;
  ```
  e apague o secret `PROSPEC_SO_BACKEND` (ou ponha `false`). Se desligou as chaves antigas (passo 5), religue-as.

## Atualizações futuras do backend
O watcher da VPS só copia o `index.html`. Quando `server/` mudar no main:
```bash
cd /opt/prospec-api/repo && git pull && cd .. && docker compose up -d --build
```
Testes do backend (no repositório, sem dependências): `cd server && node --test test/api.test.js`.
