# Prospec — prospecção de imobiliárias

App web para prospecção ativa de imobiliárias e parceiros por cidade: buscar no Google Maps, priorizar, fazer contato, marcar reuniões, montar a rota do dia e levar tudo para o calendário.

Endereço: **https://gr10.com.br/prospec/** (com o login do gr10.com.br). Versão atual em Configurações → Sobre.

## Como funciona

```
navegador ──► Caddy (gr10.com.br) ──► Authelia (senha + Face ID)
                │
                ├─ /prospec/        → index.html
                └─ /prospec/api/*   → backend prospec-api (Docker, 127.0.0.1:8083)
                                          │  chave de serviço (só no .env do servidor)
                                          ├─► Supabase: banco (REST /rest/v1)
                                          └─► Supabase: Edge Functions (Google Maps)
```

- **Front:** `index.html`, arquivo único, HTML + JS puro, sem build. Não tem chave nenhuma e não fala com o Supabase: tudo vai para `api/...`.
- **Login:** só o do gr10.com.br (Authelia, via `forward_auth` do Caddy). Sair = `/auth/logout`.
- **Backend:** `server/`, Node 22 sem dependências. Recusa pedidos sem o cabeçalho `Remote-User` e gravações de outros sites, filtra tudo pela organização do usuário e expõe só as operações que o front usa.
- **Banco:** Supabase (Postgres, região São Paulo). Depois da trava (`supabase/migrations/*_travar_rls_APLICAR_DEPOIS.sql`), só a chave de serviço acessa.
- **Google:** Places API (New), Routes API e Geocoding API, chamadas pelas Edge Functions. A chave do Google fica só no secret `GOOGLE_MAPS_KEY` do Supabase.
- **Publicação:** a VPS copia o `index.html` do branch `main` a cada 5 minutos. O backend é atualizado à parte (veja `DEPLOY-VPS.md`). O `netlify.toml` só redireciona o endereço antigo da Netlify.

## Páginas
1. **Busca:** termo livre (imobiliária, loteadora…) + cidade; marque e salve como leads.
2. **Ranking:** prioridade = nota do Google + volume de avaliações (pesos ajustáveis), nuvem de palavras das avaliações, filtros e ordem.
3. **Funil:** estágios de Novo a Parceria, Não atende o produto MOSAICO e Perdido; arrastar cards, filtros, retornos atrasados.
4. **Ficha:** contatos com WhatsApp, próximo passo, resultado da ligação, indicação, reunião, anotações e histórico.
5. **Agenda:** visões Semana, Roteiro e Lista.
6. **Rota do dia:** ordem otimizada saindo de casa e voltando, respeitando reuniões com horário marcado; exporta .ics.
7. **Configurações:** casa, regras da agenda, limites diários do Google, identidade visual.

O painel do cabeçalho mostra as consultas do Google do dia (atualiza a cada 30 s).

## Estrutura do repositório
| Caminho | O quê |
|---------|-------|
| `index.html` | O app inteiro |
| `server/` | Backend (`server.js`, `Dockerfile`, `.env.example`, testes em `test/`) |
| `supabase/functions/` | Edge Functions: `places-search`, `place-reviews`, `route-plan`, `geocode` |
| `supabase/migrations/` | Migrações SQL (a de trava só se aplica no fim do deploy) |
| `DEPLOY-VPS.md` | Passo a passo do deploy na VPS, com a ordem segura |
| `CLAUDE.md` | Contexto técnico completo para o Claude Code |
| `docs/painel-de-novidades.md` | Padrão de versões e painel de Novidades, reutilizável |
| `prospeccao-imobiliaria-prd-specs.html` | PRD e especificações originais |

## Testes
```bash
cd server && node --test test/api.test.js
```
Os testes sobem um Supabase falso e conferem as travas (login, origem), a validação e o filtro por organização.
