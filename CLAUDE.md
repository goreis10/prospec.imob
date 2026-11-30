# CLAUDE.md — Prospecção de Imobiliárias

Contexto para o Claude Code continuar este projeto. Responda sempre em português do Brasil.

## O que é
App web para prospecção ativa de imobiliárias por cidade, usado pelo Gabriel (desenvolvimento de negócios em loteamentos, Smart Realty, base em São Paulo). Fluxo: buscar imobiliárias no Google Maps → ranking → funil de contato → agenda → rota do dia otimizada (saindo de casa e voltando) → calendário.

Documentos no repositório: `README.md` (escopo e regras), `PASSO-A-PASSO.md` (setup), `prospeccao-imobiliaria-prd-specs.html` (PRD + SPECS completo, com botão de identidade MAIZ/Original).
`docs/painel-de-novidades.md`: padrão reutilizável de versões e painel de Novidades, para copiar em outros projetos.

## Infraestrutura
- **Repositório:** github.com/goreis10/prospec.imob (branch `main`). Todo push na `main` publica no Netlify.
- **Netlify:** site `prospec-imob` → https://prospec-imob.netlify.app (site id `62dd571e-b00e-4b24-beca-ebb2af854435`). Sem build: publica a raiz.
- **Supabase:** projeto `prospeccao-imobiliaria`, ref `uzwgtopkozvnkpihyrow`, região `sa-east-1`, organização GR10, plano gratuito.
- **Google Cloud:** projeto `imob-prospec`. APIs ativas: Places API (New), Routes API, Geocoding API. Chave restrita a essas três, cotas diárias baixas (SearchText e GetPlace = 30/dia), alerta de orçamento de R$ 50.

## Regras que não podem ser quebradas
- A chave do Google **nunca** vai para o front nem para o repositório. Ela fica só no secret `GOOGLE_MAPS_KEY` do Supabase e é usada pelas Edge Functions.
- O front usa apenas a chave pública (anon) do Supabase; a segurança vem das políticas RLS.
- `index.html` é arquivo único, HTML + JS puro, sem build. Bibliotecas por CDN com versão fixa (supabase-js 2.45.4 via jsDelivr, Leaflet 1.9.4 via cdnjs).
- Visual minimalista estilo Apple (identidade "Original"); identidade alternativa "MAIZ" (laranja #EA5B0C, fonte Inter) via `data-theme="maiz"`.
- Modo claro/escuro: segue o sistema; o interruptor do cabeçalho (`#modo`) grava `localStorage.modo` e define `data-mode="light|dark"` no `<html>`. Cores escuras ficam em `@media (prefers-color-scheme:dark) :root:not([data-mode="light"])` e em `:root[data-mode="dark"]`: ao mudar uma cor escura, mude nos dois blocos.
- Textos da interface em português, voz ativa, frases curtas.
- `id`s únicos na página inteira: filtros do Funil usam `f*` (`fBusca`, `fReu`, `fPasso`…); campos novos da ficha usam o prefixo `ficha` (`fichaReu`, `fichaPasso`). Um `id` repetido já quebrou o salvar da ficha (1.5–1.11).

## Banco (schema public, todas as tabelas com RLS)
- `organizacoes` (`score_params` jsonb: pesos da prioridade), `perfis` (papel: admin | prospector | sdr | leitor), `configuracoes` (casa + `regras_agenda` jsonb, só o dono vê)
- `imobiliarias` (única por `place_id`; só o service role grava, via Edge Function; `comentarios` + `comentarios_em` vêm da `place-reviews`)
- `leads` (relação org × imobiliária; `estagio`: novo | contatado | respondeu | reuniao_marcada | reuniao_feita | parceria | nao_atende | perdido (`nao_atende` = "Não atende o produto MOSAICO"); `contatos` jsonb = lista de `{nome, cargo, telefone}`, editada na ficha; próximo passo em `proximo_tipo` (ligar | whatsapp | visita | aguardar), `proximo_em`, `proximo_contato`, `proximo_obs`; `indicado_por` → lead que indicou; `score` calculado por trigger via `privado.score_lead` com os `score_params` da org)
- `interacoes` (histórico; mudança de estágio gera registro automático por trigger)
- `uso_api` (cada consulta ao Google feita pelo app: `api` busca | avaliacoes | rota | endereco, `qtd`; RLS por org; na publicação `supabase_realtime`)
- `rotas`, `rota_eventos` (criadas, ainda não usadas pelo front)
- Funções auxiliares de RLS em `privado.minha_org()` e `privado.meu_papel()` (schema fora da API).
- Trigger em `auth.users`: no primeiro login cria organização, perfil admin e configurações padrão.
- RPCs: `salvar_score_params(p)` (só admin; salva e recalcula), `recalcular_scores()` e `criar_lead_manual(...)` (security definer; cria imobiliária `place_id = manual:<uuid>` + lead, com `indicado_por` opcional).
- Migrações aplicadas: `esquema_inicial`, `endurecer_funcoes`, `prioridade_parametrizavel`, `estagio_nao_atende`, `contatos_lead`, `proximo_passo_indicacao`, `uso_api` (arquivos em `supabase/migrations/`).

## Edge Functions (verify_jwt = true)
- `places-search`: POST `{cidade, uf, termo?, pageToken?}` → Text Search; com o termo padrão "imobiliária" usa o tipo `real_estate_agency` com filtro estrito, com outro termo a busca é livre (1.13); upsert em `imobiliarias`, devolve `{resultados[], nextPageToken}` com `na_base`.
- `route-plan`: POST `{origem:{lat,lng}, paradas:[{lat,lng}], partida}` → Routes API `computeRoutes` com `optimizeWaypointOrder`, casa→paradas→casa; `otimizar:false` mantém a ordem enviada (reordenação manual); tenta TRAFFIC_AWARE e cai para TRAFFIC_UNAWARE. Devolve `{ordem[], legs[{min,km}], km_total, polyline, transito}`.
- `geocode`: POST `{endereco}` → Geocoding API (região BR, pt-BR). Devolve `{lat, lng, endereco_formatado, parcial}`. 
- `place-reviews`: POST `{ids: imobiliaria_id[]}` (até 10, só leads da org) → Place Details `reviews` (até 5 por lugar), grava em `imobiliarias.comentarios`. Devolve `{atualizadas[], falhas, limite}`.
- Código das funções versionado em `supabase/functions/`.

## Regras de negócio
- **Score:** `peso_nota × (nota/5) + peso_volume × min(log10(avaliações+1)/log10(ref), 1)`, pesos normalizados para 100. Padrão 60/40, ref 500. Opcional: média bayesiana `(v·R + m·C)/(v+m)`, C = média da cidade. `scoreParts` no front espelha `public.calc_score`; editável no Ranking (prévia ao vivo).
- **Agenda do dia:** primeira reunião entre 9h30 e 10h (não sair de casa antes de 6h30); reunião de 1h30; intervalo mínimo de 15 min com horários arredondados a 15 min; almoço de 1h, flexível na janela 12h–14h (entra ao fim da reunião que passa das 12h ou antes de uma que terminaria após as 14h); volta para casa após a última. Exporta .ics com blocos de viagem, deslocamento, reunião, almoço e volta.

## Versões (estilo iOS)
- Formato `PRINCIPAL.SECUNDÁRIA.CORREÇÃO`, sem zero final: `1.2`, `1.2.1`, `2.0`.
  - **Principal** (2.0): nova fase do produto ou mudança grande de fluxo (ex.: Fase 3).
  - **Secundária** (1.3): recursos novos visíveis ao usuário.
  - **Correção** (1.2.1): consertos, ajustes visuais e textos.
- Fonte única: array `NOVIDADES` no `index.html` (a primeira entrada é a versão atual, `VERSAO`). Cada publicação na `main` acrescenta uma entrada no topo, com data e itens em português, voz ativa, frases curtas.
- O app mostra a versão em Configurações → Sobre e abre "Novidades" uma vez após cada atualização (`localStorage.versao_vista`).
- Título do PR e do commit na `main`: `Prospecção X.Y.Z: resumo`. Mudanças só de documentação não mudam a versão. (Tags `vX.Y.Z` não são criadas: o ambiente do Claude só envia a branch de trabalho.)
- Histórico: 1.0 (primeira versão), 1.1 (geocodificação), 1.2 (layout fluido, prioridade parametrizável, nuvem, arrastar, reordenar), 1.2.1 (favicon), 1.3 (versões e novidades), 1.4 (X para fechar diálogos, ajustar/excluir reunião na Agenda, puxar agenda do dia na Rota), 1.5 (filtros e ordenação no Funil), 1.6 (Ranking com cabeçalho compacto, filtros e ordem por coluna; Funil na altura da janela; Agenda em semana; notas curtas sob os títulos), 1.7 (Agenda: visão Roteiro), 1.8 (botão de modo claro/escuro no cabeçalho), 1.9 (estágio Não atende o produto MOSAICO), 1.10 (contatos por imobiliária com WhatsApp; conserto do toque no card do Funil), 1.11 (próximo passo, resultado da ligação, indicação, definição dos estágios), 1.12 (rota e agenda pelo horário marcado; resultado Marquei reunião; conserto do campo Reunião da ficha), 1.13 (Busca com termo livre e sugestões), 1.14 (painel de consultas do Google no cabeçalho, em tempo real).

## Status
- Interface: layout fluido (ocupa a largura da janela), nuvem de palavras das avaliações no Ranking (clique filtra a tabela), arrastar cards no Funil (no toque, segurar 300 ms), reordenar visitas na Rota do dia (alça ou setas; recalcula pelo Google sem otimizar). Diálogos têm X no topo. Agenda: ajustar horário e excluir reunião (excluir limpa `reuniao_em` e volta `reuniao_marcada` → `respondeu`). Rota: "Puxar agenda do dia" monta a rota com as reuniões da data na ordem e nos horários marcados (`buildAgenda`), encaixa almoço se couber e avisa atraso. Funil: barra de filtros (busca por nome/endereço, cidade, prioridade mínima, nota mínima, com/sem reunião) e ordenação dentro das colunas (prioridade, nome, nota, avaliações, reunião mais próxima, atualizado recentemente); filtros salvos em `localStorage.funil_filtros`.
- Layout 1.6: texto sob cada título é uma nota curta (`.lead`, 14px). Ranking: pesos (`<details>` recolhido) e nuvem compacta ao lado do título; barra de filtros (busca, cidade, estágio, prioridade mín., nota mín., palavra da nuvem) e ordem pelo seletor ou clicando no título da coluna (`localStorage.rk_filtros`). Funil: `body.fit` + `fitBoard()` ajustam o quadro à altura da janela; cada etapa rola em `.col-list` (arrasto rola a etapa perto das bordas). Agenda: visões Semana (padrão) e Lista (`localStorage.agenda_vista`); a semana usa `eventosDia()` → `buildAgenda` com tempos estimados por distância (`mins`), sem chamar o Google; ícones 🤝 🚗 🍽️ 🏠; abre na semana atual ou na da próxima reunião. Visão Roteiro (`renderRoteiro`): um dia de visita por linha numa régua de horas comum, com 🏠 saída/chegada, 🚗 deslocamentos, 🤝 reuniões e 🍽️ almoço; resumo de dias, reuniões, km e tempo no trânsito (estimados); filtros Próximas/Todas (`localStorage.agenda_periodo`) e Minimizar/Ocultar dias vazios (`localStorage.agenda_vazios`); tocar no dia abre a Semana dele.
- Contatos (1.10): seção na ficha com nome, cargo e telefone, botões WhatsApp (`waLink`, prefixa 55) e Ligar, editar e remover; salva na hora em `leads.contatos` sem perder o resto da ficha. O card do Funil mostra o contato principal. Se a coluna não existir, `loadLeads` carrega sem ela (`semContatos`) e a ficha avisa.
- 1.11: **próximo passo** por lead (caixa na ficha com Feito/Editar; card do Funil mostra o passo, laranja se atrasado; faixa "Retornos" acima do quadro; filtro e ordem por próximo passo). **Resultado da ligação** (`RES`): Falei com o responsável → Respondeu; Pediu retorno / Vão me ligar / Indicou outra → Contatado; Não atendeu (não muda estágio); Sem interesse → Perdido e limpa o passo. O estágio só avança, exceto Sem interesse. Cada resultado grava em `interacoes`, sugere o próximo passo em dias úteis (`uteis`) e cadastra o contato citado. **Indicação**: busca pelo nome na `places-search` (1 consulta) ou cadastro à mão (`criar_lead_manual`, com `geocode` do endereço); o lead novo recebe `indicado_por` e o selo "Indicação". `loadLeads` tolera colunas ausentes (`EXTRA`, `faltam`, `semCol`). Definições: Contatado = já liguei, sem falar com quem decide; Respondeu = falei com o responsável e há interesse (`DESC`, nota do Funil e dica no título da coluna).
- 1.12: **horário marcado** = `marcado(l)`: reunião da ficha ou, sem ela, próximo passo "Visitar" com data. Rota do dia: `montarRota` → se houver horários marcados no dia (`fixosDoDia`), `planejar` põe as fixas em ordem de horário e encaixa as livres nos intervalos (mais próxima primeiro), chama `route-plan` com `otimizar:false` e `buildAgenda` mantém as fixas (`fixo`, 📌, aviso de atraso) e agenda as livres no primeiro horário possível; sem horários marcados, otimiza como antes. Reordenar mantém os horários; "Otimizar de novo" replaneja. Agenda (Semana, Roteiro) e "Puxar agenda do dia" usam `marcado`. Resultado **Marquei reunião** grava `reuniao_em`, estágio Reunião marcada e limpa o próximo passo. Card do Funil mostra 🤝 a reunião.
- 1.13: Busca com campo "O que buscar" (`#termo`, lembrado em `localStorage.busca_termo`) e botões de sugestão (`SUGESTOES`); tocar numa sugestão só preenche o termo (não gasta cota). O termo vai para `places-search`.
- 1.14: toda chamada às Edge Functions passa por `fn()`, que traduz erro de cota (`msgCota`) e registra o uso (`contarUso` → `uso_api`; avaliações contam `atualizadas + falhas`). Cabeçalho mostra `#uso` (🔍 ⭐ 🚗 📍 usado/limite, laranja ≥ 80%, vermelho no limite); toque abre o detalhe do dia e dos últimos 7 dias. "Hoje" segue o dia do Google (meia-noite do Pacífico, `inicioDiaPT`). Tempo real via `sb.channel('uso_api')`. Limites em Configurações (`limBusca`, `limAval`, `limRota`, `limEnd`, salvos em `regras_agenda`). Sem a tabela, o painel some e o resto funciona.
- Feito: protótipo, PRD, Google Cloud, Supabase (schema, RLS, funções), login por link mágico, busca real, rota real, deploy Netlify, geocodificação do endereço de casa.
- Pendente do lado do Gabriel: confirmar Site URL e Redirect URLs em Supabase → Authentication → URL Configuration (`https://prospec-imob.netlify.app`); preencher o endereço de casa em Configurações e tocar em Localizar.

## Próximos passos (backlog)
1. Testar ponta a ponta: login, busca em São José dos Campos/SP, salvar leads, montar rota.
2. Salvar rotas confirmadas em `rotas`/`rota_eventos`.
3. Convite de membros para a mesma organização (hoje cada cadastro cria uma org).
4. Motivo de perda; Google Calendar API no lugar do .ics.
5. Fase 3: corretores autônomos (campo `tipo` já existe), roteiro de vários dias, PWA.
